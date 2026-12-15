/**
 * 第 2–6 类 loader：middleware、extend、service、controller、router-schema。
 * 先登记全部名称，再解析引用；结果与文件顺序无关。同一目录下两个文件得到同一个注册键时失败并给出两个来源。
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Extend, Middleware, ServerApp } from '../types'
import { importDefault, isPlainObject, listModules, lookup, registryPath, relative, report, type LoadContext } from './files'

export interface Entry {
  /** 相对业务根目录的文件路径。 */
  readonly file: string
  readonly value: unknown
}

/** 读取目录下全部模块的默认导出，按点分注册键登记。 */
export async function collect(ctx: LoadContext, dir: string): Promise<Map<string, Entry>> {
  const out = new Map<string, Entry>()
  const abs = path.join(ctx.root, dir)
  for (const file of await listModules(abs)) {
    const keys = registryPath(ctx, abs, file)
    if (!keys) continue
    const name = keys.join('.')
    const rel = relative(ctx.root, file)
    const clash = [...out].find(([other]) => other === name || other.startsWith(`${name}.`) || name.startsWith(`${other}.`))
    if (clash) {
      report(ctx, { code: 'VSA_E_DUPLICATE_NAME', file: rel, message: `注册键 "${name}" 与 ${clash[1].file}（"${clash[0]}"）冲突`, hint: '重命名其中一个文件；文件名转驼峰后不能相同，文件也不能与同名目录并存' })
      continue
    }
    const loaded = await importDefault(ctx, file)
    if (loaded.ok) out.set(name, { file: rel, value: loaded.value })
  }
  return out
}

/** 把点分注册键展开成嵌套对象；叶子用 getter 取值。 */
function buildTree(names: readonly string[], get: (name: string) => unknown): Record<string, unknown> {
  const tree: Record<string, unknown> = {}
  for (const name of names) {
    const keys = name.split('.')
    let node = tree
    for (const key of keys.slice(0, -1)) {
      node[key] ??= {}
      node = node[key] as Record<string, unknown>
    }
    Object.defineProperty(node, keys[keys.length - 1] ?? name, { enumerable: true, get: () => get(name) })
  }
  return tree
}

// ── 2 middleware ──────────────────────────────────────────────

export interface MiddlewareResult {
  readonly tree: Record<string, unknown>
  readonly byName: ReadonlyMap<string, Middleware>
  /** app/middleware.ts 声明的全局顺序。 */
  readonly global: readonly Middleware[]
}

export async function loadMiddleware(ctx: LoadContext): Promise<MiddlewareResult> {
  const entries = await collect(ctx, 'app/middleware')
  const byName = new Map<string, Middleware>()
  for (const [name, entry] of entries) {
    if (typeof entry.value === 'function') byName.set(name, entry.value as Middleware)
    else report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, path: 'default', message: '中间件的默认导出必须是函数', hint: 'export default defineMiddleware(async (ctx) => { ... })' })
  }

  const global: Middleware[] = []
  const orderFile = ['ts', 'mts', 'js', 'mjs'].map((ext) => path.join(ctx.root, 'app', `middleware.${ext}`)).find((f) => existsSync(f))
  if (orderFile) {
    const rel = relative(ctx.root, orderFile)
    const loaded = await importDefault(ctx, orderFile)
    if (loaded.ok && !(Array.isArray(loaded.value) && loaded.value.every((n) => typeof n === 'string'))) {
      report(ctx, { code: 'VSA_E_TYPE', file: rel, path: 'default', message: '全局中间件顺序必须是字符串数组', hint: "export default ['trace', 'auth']" })
    } else if (loaded.ok) {
      const names = loaded.value as string[]
      names.forEach((name, i) => {
        const found = byName.get(name)
        if (found) global.push(found)
        else report(ctx, { code: 'VSA_E_MIDDLEWARE_NOT_FOUND', file: rel, path: `[${String(i)}]`, message: `找不到中间件 "${name}"`, hint: `新建 app/middleware/${name.split('.').join('/')}.ts`, near: { value: name, options: [...byName.keys()] } })
      })
      const dup = names.find((n, i) => names.indexOf(n) !== i)
      if (dup !== undefined) report(ctx, { code: 'VSA_E_DUPLICATE_NAME', file: rel, message: `中间件 "${dup}" 在全局顺序中出现了两次`, hint: '每个中间件只写一次' })
    }
  }
  return { tree: buildTree([...byName.keys()], (n) => byName.get(n)), byName, global }
}

// ── 3 extend ──────────────────────────────────────────────────

/** 会在关闭时释放的资源。 */
export interface Closer {
  readonly name: string
  close(): Promise<void>
}

function closerOf(name: string, value: unknown): Closer | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as { close?: unknown; dispose?: unknown; [Symbol.asyncDispose]?: unknown }
  const fn = typeof v[Symbol.asyncDispose] === 'function' ? v[Symbol.asyncDispose] : typeof v.close === 'function' ? v.close : typeof v.dispose === 'function' ? v.dispose : null
  if (typeof fn !== 'function') return null
  return { name, close: async () => void (await (fn as () => unknown).call(value)) }
}

export async function loadExtends(ctx: LoadContext, app: Record<string, unknown>, reserved: readonly string[], closers: Closer[]): Promise<void> {
  const entries = await collect(ctx, 'app/extend')
  for (const [name, entry] of entries) {
    if (typeof entry.value !== 'function') {
      report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, path: 'default', message: '扩展的默认导出必须是函数 (app) => 值', hint: 'export default defineExtend(async (app) => createPool(app.config.db))' })
      continue
    }
    const keys = name.split('.')
    const top = keys[0] ?? name
    if (reserved.includes(top) || (keys.length === 1 && Object.hasOwn(app, top))) {
      report(ctx, { code: 'VSA_E_DUPLICATE_NAME', file: entry.file, message: `扩展不能覆盖 app.${top}`, hint: `重命名该文件；保留的名称有：${reserved.join('、')}` })
      continue
    }
    let value: unknown
    try {
      value = await (entry.value as Extend)(app as unknown as ServerApp)
    } catch (error) {
      report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, message: `扩展初始化失败：${error instanceof Error ? error.message : String(error)}`, hint: '检查该扩展依赖的配置与外部服务' })
      continue
    }
    let node = app
    for (const key of keys.slice(0, -1)) {
      node[key] ??= {}
      node = node[key] as Record<string, unknown>
    }
    node[keys[keys.length - 1] ?? name] = value
    const closer = closerOf(name, value)
    if (closer) closers.push(closer)
  }
}

// ── 4 service / 5 controller ─────────────────────────────────

type Constructor = new (app: ServerApp) => object

function isClass(value: unknown): value is Constructor {
  return typeof value === 'function' && typeof (value as { prototype?: unknown }).prototype === 'object'
}

/**
 * 服务与控制器按需构造（首次访问时 new，之后复用），所以构造函数里可以访问其他服务，不依赖文件顺序。
 * 登记完成后逐个访问一遍，让构造错误与循环依赖在启动时就带着文件路径报告出来。
 */
export async function loadInstances(ctx: LoadContext, app: ServerApp, dir: string, label: string): Promise<{ tree: Record<string, unknown>; entries: ReadonlyMap<string, Entry> }> {
  const entries = await collect(ctx, dir)
  const classes = new Map<string, Constructor>()
  for (const [name, entry] of entries) {
    if (isClass(entry.value)) classes.set(name, entry.value)
    else report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, path: 'default', message: `${label}的默认导出必须是类`, hint: `export default class extends ${label === '服务' ? 'Service' : 'Controller'} { ... }` })
  }
  const cache = new Map<string, object>()
  const building: string[] = []
  const tree = buildTree([...classes.keys()], (name) => {
    const hit = cache.get(name)
    if (hit) return hit
    if (building.includes(name)) throw new Error(`${label}在构造时循环引用：${[...building, name].join(' → ')}`)
    building.push(name)
    try {
      const Cls = classes.get(name) as Constructor
      const instance = new Cls(app)
      cache.set(name, instance)
      return instance
    } finally {
      building.pop()
    }
  })
  return { tree, entries: new Map([...entries].filter(([n]) => classes.has(n))) }
}

/** 逐个构造，报告构造错误。 */
export function instantiateAll(ctx: LoadContext, tree: Record<string, unknown>, entries: ReadonlyMap<string, Entry>, label: string): void {
  for (const [name, entry] of entries) {
    try {
      lookup(tree, name.split('.'))
    } catch (error) {
      report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, message: `${label} ${name} 构造失败：${error instanceof Error ? error.message : String(error)}`, hint: '构造函数里只做轻量的准备；需要异步初始化的资源放到 app/extend/' })
    }
  }
}

// ── 6 router-schema ──────────────────────────────────────────

export async function loadRouterSchemas(ctx: LoadContext): Promise<Map<string, Entry>> {
  const entries = await collect(ctx, 'app/router-schema')
  for (const [name, entry] of entries) {
    if (!isPlainObject(entry.value)) {
      report(ctx, { code: 'VSA_E_SERVER_FILE', file: entry.file, path: 'default', message: '规则文件的默认导出必须是对象', hint: "export default defineRouteSchema({ body: { type: 'object', properties: { ... } } })" })
      entries.delete(name)
    }
  }
  return entries
}
