/**
 * 第 7 类 loader：路由。每条路由是“方法 + 路径 + 处理器 + schema”，schema 可内联，也可引用 app/router-schema/ 的注册键。
 * 引用不存在的处理器、规则或中间件，路由重复，写接口没有 body 规则，登记了却没被引用的规则文件——都在启动时失败。
 */
import type { Middleware, RequestContext } from '../types'
import { isPlainObject, lookup, report, type LoadContext } from './files'
import { collect, type Entry } from './registry'

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const
type Method = (typeof METHODS)[number]
const WRITE: readonly Method[] = ['POST', 'PUT', 'PATCH']
const ROUTE_KEY = /^([A-Z]+) (\/\S*)$/
const ROUTE_KEYS = ['handler', 'schema', 'middleware']
const SCHEMA_KEYS = ['params', 'querystring', 'query', 'headers', 'body', 'response']

export interface ResolvedRoute {
  readonly method: Method
  readonly url: string
  /** 声明所在文件与键，用于诊断。 */
  readonly file: string
  readonly key: string
  readonly handlerName: string
  readonly handler: (ctx: RequestContext) => unknown
  readonly schema: Readonly<Record<string, unknown>> | undefined
  readonly middleware: readonly Middleware[]
}

/** 写接口默认拒绝未知字段：对象规则没写 additionalProperties 时补上 false（逐层）。 */
export function closeObjects(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(closeObjects)
  if (!isPlainObject(schema)) return schema
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'properties' && isPlainObject(value)) out[key] = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, closeObjects(v)]))
    else if (key === 'items' || key === 'allOf' || key === 'anyOf' || key === 'oneOf') out[key] = closeObjects(value)
    else out[key] = value
  }
  const isObject = out['type'] === 'object' || (Array.isArray(out['type']) && out['type'].includes('object')) || isPlainObject(out['properties'])
  if (isObject && out['additionalProperties'] === undefined && out['patternProperties'] === undefined) out['additionalProperties'] = false
  return out
}

/** 只用于冲突判断：/products/:id 与 /products/:key 是同一条路由。 */
function shape(url: string): string {
  return url.replace(/:[^/]+/g, ':').replace(/\*.*/, '*')
}

/** 控制器上可作为处理器的方法名（用于“你是不是想写”）。 */
function handlerNames(controllers: Readonly<Record<string, unknown>>, entries: ReadonlyMap<string, Entry>): string[] {
  const out: string[] = []
  for (const name of entries.keys()) {
    let instance: unknown
    try {
      instance = lookup(controllers, name.split('.'))
    } catch {
      continue
    }
    for (let proto: unknown = Object.getPrototypeOf(instance); proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
      for (const key of Object.getOwnPropertyNames(proto)) {
        const desc = Object.getOwnPropertyDescriptor(proto, key)
        if (key !== 'constructor' && typeof desc?.value === 'function') out.push(`${name}.${key}`)
      }
    }
  }
  return [...new Set(out)].sort()
}

export async function loadRoutes(
  ctx: LoadContext,
  refs: {
    controllers: Readonly<Record<string, unknown>>
    controllerEntries: ReadonlyMap<string, Entry>
    schemas: ReadonlyMap<string, Entry>
    middleware: ReadonlyMap<string, Middleware>
  },
): Promise<ResolvedRoute[]> {
  const files = await collect(ctx, 'app/router')
  const routes: ResolvedRoute[] = []
  const seen = new Map<string, { file: string; key: string }>()
  const used = new Set<string>()
  let names: string[] | null = null

  for (const entry of files.values()) {
    if (!isPlainObject(entry.value)) {
      report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, path: 'default', message: '路由文件的默认导出必须是对象', hint: "export default defineRoutes({ 'GET /api/v1/products': { handler: 'product.list' } })" })
      continue
    }
    for (const [key, raw] of Object.entries(entry.value)) {
      const at = (sub?: string) => (sub ? `["${key}"].${sub}` : `["${key}"]`)
      const match = ROUTE_KEY.exec(key)
      const method = match?.[1] as Method | undefined
      const url = match?.[2]
      if (!match || !method || !url || !METHODS.includes(method)) {
        report(ctx, { code: 'VSA_E_ROUTE_INVALID', file: entry.file, path: at(), message: `路由键 "${key}" 不是 "方法 /路径" 的形式`, hint: `方法用大写：${METHODS.join('、')}；例如 'GET /api/v1/products'` })
        continue
      }
      if (!isPlainObject(raw)) {
        report(ctx, { code: 'VSA_E_ROUTE_INVALID', file: entry.file, path: at(), message: '路由声明必须是对象', hint: "{ handler: 'product.list', schema: { ... } }" })
        continue
      }
      for (const k of Object.keys(raw)) {
        if (!ROUTE_KEYS.includes(k)) report(ctx, { code: 'VSA_E_UNKNOWN_KEY', file: entry.file, path: at(k), message: `未知键 "${k}"`, hint: `路由只允许 ${ROUTE_KEYS.join('、')}`, near: { value: k, options: ROUTE_KEYS } })
      }

      const before = ctx.diagnostics.length
      const conflict = seen.get(`${method} ${shape(url)}`)
      if (conflict) report(ctx, { code: 'VSA_E_ROUTE_CONFLICT', file: entry.file, path: at(), message: `路由与 ${conflict.file} 的 "${conflict.key}" 重复`, hint: '同一方法与路径只能声明一次；参数名不同也算同一条路由' })
      else seen.set(`${method} ${shape(url)}`, { file: entry.file, key })

      // 处理器
      const handlerName = raw['handler']
      let handler: ((ctx: RequestContext) => unknown) | null = null
      if (typeof handlerName !== 'string' || !handlerName.includes('.')) {
        report(ctx, { code: 'VSA_E_ROUTE_INVALID', file: entry.file, path: at('handler'), message: 'handler 必须是 "控制器.方法" 形式的字符串', hint: "例如 'product.list' 指向 app/controller/product.ts 的 list 方法" })
      } else {
        const parts = handlerName.split('.')
        const methodName = parts.pop() ?? ''
        const instance = lookup(refs.controllers, parts)
        const fn = typeof instance === 'object' && instance !== null ? (instance as Record<string, unknown>)[methodName] : undefined
        if (typeof fn === 'function') handler = (c) => (fn as (c: RequestContext) => unknown).call(instance, c)
        else {
          names ??= handlerNames(refs.controllers, refs.controllerEntries)
          report(ctx, {
            code: 'VSA_E_HANDLER_NOT_FOUND',
            file: entry.file,
            path: at('handler'),
            message: `找不到处理器 "${handlerName}"`,
            hint: instance === undefined ? `新建 app/controller/${parts.join('/')}.ts 并默认导出控制器类` : `在控制器 ${parts.join('.')} 上添加方法 ${methodName}`,
            near: { value: handlerName, options: names },
          })
        }
      }

      // 规则
      let schema: Record<string, unknown> | undefined
      const rawSchema = raw['schema']
      if (typeof rawSchema === 'string') {
        const found = refs.schemas.get(rawSchema)
        if (found) {
          used.add(rawSchema)
          schema = found.value as Record<string, unknown>
        } else {
          report(ctx, { code: 'VSA_E_SCHEMA_NOT_FOUND', file: entry.file, path: at('schema'), message: `找不到规则 "${rawSchema}"`, hint: `新建 app/router-schema/ 下对应的文件（文件名转驼峰即注册键），或改为内联 schema`, near: { value: rawSchema, options: [...refs.schemas.keys()] } })
        }
      } else if (rawSchema !== undefined && !isPlainObject(rawSchema)) {
        report(ctx, { code: 'VSA_E_ROUTE_INVALID', file: entry.file, path: at('schema'), message: 'schema 必须是对象或规则注册键', hint: "{ body: { type: 'object', properties: { ... } } } 或 'productPatch'" })
      } else if (rawSchema !== undefined) {
        schema = rawSchema
      }
      if (schema) {
        for (const k of Object.keys(schema)) {
          if (!SCHEMA_KEYS.includes(k)) report(ctx, { code: 'VSA_E_UNKNOWN_KEY', file: typeof rawSchema === 'string' ? (refs.schemas.get(rawSchema)?.file ?? entry.file) : entry.file, path: typeof rawSchema === 'string' ? k : at(`schema.${k}`), message: `未知的 schema 键 "${k}"`, hint: `schema 只允许 ${SCHEMA_KEYS.join('、')}`, near: { value: k, options: SCHEMA_KEYS } })
        }
        const { query, ...rest } = schema
        schema = query !== undefined && rest['querystring'] === undefined ? { ...rest, querystring: query } : rest
      }
      if (WRITE.includes(method) && schema?.['body'] === undefined) {
        report(ctx, { code: 'VSA_E_ROUTE_INVALID', file: entry.file, path: at('schema'), message: `写接口 ${method} 没有声明 body 规则`, hint: "写接口必须校验请求体，例如 schema: { body: { type: 'object', properties: { name: { type: 'string' } } } }；未声明的字段会被拒绝" })
      }
      if (schema && WRITE.includes(method)) schema = { ...schema, body: closeObjects(schema['body']) }

      // 路由级中间件
      const middleware: Middleware[] = []
      const rawMiddleware = raw['middleware']
      if (rawMiddleware !== undefined) {
        if (!Array.isArray(rawMiddleware) || !rawMiddleware.every((n) => typeof n === 'string')) {
          report(ctx, { code: 'VSA_E_ROUTE_INVALID', file: entry.file, path: at('middleware'), message: 'middleware 必须是字符串数组', hint: "middleware: ['auth']" })
        } else {
          rawMiddleware.forEach((name: string, i) => {
            const found = refs.middleware.get(name)
            if (found) middleware.push(found)
            else report(ctx, { code: 'VSA_E_MIDDLEWARE_NOT_FOUND', file: entry.file, path: at(`middleware[${String(i)}]`), message: `找不到中间件 "${name}"`, hint: `新建 app/middleware/${name.split('.').join('/')}.ts`, near: { value: name, options: [...refs.middleware.keys()] } })
          })
        }
      }

      if (ctx.diagnostics.length === before && handler && typeof handlerName === 'string') {
        routes.push({ method, url, file: entry.file, key, handlerName, handler, schema, middleware })
      }
    }
  }

  for (const [name, entry] of refs.schemas) {
    if (!used.has(name)) report(ctx, { code: 'VSA_E_SCHEMA_UNUSED', file: entry.file, message: `规则 "${name}" 没有被任何路由引用`, hint: `在路由里写 schema: '${name}'，或删除该文件；校验不允许“加载了但没有接线”` })
  }
  return routes
}
