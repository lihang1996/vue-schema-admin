/**
 * Fastify 适配器：只按结构使用 Fastify 的少数接口，不引用它的类型，纯前端项目没装 Fastify 也能通过类型检查。
 *
 * 请求处理顺序（technical-design §13.2）：
 *   接收（请求标识、体积上限）→ 全局中间件与路由中间件（onRequest，早于解析与校验，所以未登录先得 401）
 *   → 参数校验（拒绝未知写入字段）→ 控制器 → 统一错误体 → 结束时释放资源（客户端断开同样释放）。
 */
import { randomUUID } from 'node:crypto'
import type { IncomingHttpHeaders, ServerResponse } from 'node:http'
import { HttpError, type FieldIssue } from '../http-error'
import type { Middleware, RequestContext, ServerApp } from '../types'
import type { ResolvedRoute } from '../loader/router'

/** 框架调用工厂时传入的选项（Fastify 选项的子集）。 */
export interface FastifyOptions {
  readonly logger: boolean
  readonly bodyLimit: number
  readonly genReqId: (req: { readonly headers: IncomingHttpHeaders }) => string
  readonly ajv: { readonly customOptions: Readonly<Record<string, unknown>> }
}

/** 宿主传入的 Fastify 工厂：import Fastify from 'fastify' 的默认导出即可。 */
export type FastifyFactory = (options: FastifyOptions) => unknown

interface LikeRequest {
  readonly id: string
  readonly method: string
  readonly url: string
  readonly params: unknown
  readonly query: unknown
  readonly body: unknown
  readonly headers: Record<string, string | string[] | undefined>
  readonly log: { error(obj: unknown, msg?: string): void }
}

interface LikeReply {
  code(status: number): LikeReply
  header(name: string, value: string): LikeReply
  send(payload?: unknown): LikeReply
  readonly sent: boolean
  readonly raw: ServerResponse
}

interface LikeError {
  readonly statusCode?: number
  readonly code?: string
  readonly message?: string
  readonly validation?: readonly { instancePath?: string; keyword?: string; params?: Record<string, unknown>; message?: string }[]
  readonly validationContext?: string
}

type Hook = (request: LikeRequest, reply: LikeReply) => Promise<void>

/** Fastify 实例中被用到的部分。 */
export interface FastifyLike {
  addHook(name: 'onRequest', hook: Hook): unknown
  route(options: { method: string; url: string; schema?: unknown; onRequest?: Hook; handler: (request: LikeRequest, reply: LikeReply) => Promise<unknown> }): unknown
  setErrorHandler(handler: (error: LikeError, request: LikeRequest, reply: LikeReply) => unknown): unknown
  setNotFoundHandler(handler: (request: LikeRequest, reply: LikeReply) => unknown): unknown
  ready(): PromiseLike<unknown>
  listen(options: { port: number; host: string }): Promise<string>
  close(): PromiseLike<unknown>
}

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/

/** 合法的 x-request-id 原样沿用，便于跨服务追踪；否则生成新的。 */
export function requestIdOf(req: { readonly headers: IncomingHttpHeaders }): string {
  const header = req.headers['x-request-id']
  const value = Array.isArray(header) ? header[0] : header
  return typeof value === 'string' && REQUEST_ID.test(value) ? value : `req_${randomUUID().replace(/-/g, '')}`
}

export function fastifyOptions(settings: { bodyLimit: number; logger: boolean }): FastifyOptions {
  return {
    logger: settings.logger,
    bodyLimit: settings.bodyLimit,
    genReqId: requestIdOf,
    // removeAdditional 必须关闭：Fastify 默认会悄悄删掉未知字段，这里要求明确拒绝。
    ajv: { customOptions: { removeAdditional: false, allErrors: true, coerceTypes: 'array', useDefaults: true } },
  }
}

/** 检查工厂返回的对象确实是 Fastify 实例。 */
export function asFastify(value: unknown): FastifyLike {
  const needed = ['addHook', 'route', 'setErrorHandler', 'setNotFoundHandler', 'ready', 'listen', 'close'] as const
  const missing = needed.filter((k) => typeof (value as Record<string, unknown> | null)?.[k] !== 'function')
  if (missing.length > 0) throw new TypeError(`fastify 工厂返回的不是 Fastify 实例（缺少 ${missing.join('、')}）。请传入 import Fastify from 'fastify' 的默认导出`)
  return value as FastifyLike
}

const MESSAGES: Readonly<Record<string, (p: Record<string, unknown>) => string>> = {
  required: () => '必填',
  additionalProperties: () => '不允许的字段',
  type: (p) => `类型应为 ${String(p['type'])}`,
  minLength: (p) => `至少 ${String(p['limit'])} 个字符`,
  maxLength: (p) => `最多 ${String(p['limit'])} 个字符`,
  minimum: (p) => `不能小于 ${String(p['limit'])}`,
  maximum: (p) => `不能大于 ${String(p['limit'])}`,
  exclusiveMinimum: (p) => `必须大于 ${String(p['limit'])}`,
  exclusiveMaximum: (p) => `必须小于 ${String(p['limit'])}`,
  enum: (p) => `只能是 ${Array.isArray(p['allowedValues']) ? p['allowedValues'].map(String).join('、') : '允许的值之一'}`,
  pattern: () => '格式不正确',
  format: (p) => `格式应为 ${String(p['format'])}`,
  minItems: (p) => `至少 ${String(p['limit'])} 项`,
  maxItems: (p) => `最多 ${String(p['limit'])} 项`,
}

/** ajv 错误 → 统一字段错误。请求体字段直接写字段路径（name、items.0.qty），其他部分加前缀（query.page）。 */
export function validationFields(error: LikeError): FieldIssue[] {
  const prefix = error.validationContext === 'body' || error.validationContext === undefined ? '' : `${error.validationContext === 'querystring' ? 'query' : error.validationContext}.`
  const out: FieldIssue[] = []
  for (const item of error.validation ?? []) {
    const params = item.params ?? {}
    const segments = (item.instancePath ?? '').split('/').filter(Boolean).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    const extra = item.keyword === 'required' ? params['missingProperty'] : item.keyword === 'additionalProperties' ? params['additionalProperty'] : undefined
    if (typeof extra === 'string') segments.push(extra)
    const message = (item.keyword && MESSAGES[item.keyword]?.(params)) ?? item.message ?? '不合法'
    const path = `${prefix}${segments.join('.')}`
    if (!out.some((f) => f.path === path && f.message === message)) out.push({ path: path || prefix.replace(/\.$/, '') || 'body', message })
  }
  return out
}

/** 非业务抛出的 4xx（体积超限、JSON 写错、媒体类型不支持）给出可读的说明。 */
function clientMessage(error: LikeError): { code: string; message: string } {
  switch (error.code) {
    case 'FST_ERR_CTP_BODY_TOO_LARGE':
      return { code: 'VSA_E_BODY_TOO_LARGE', message: '请求体超过上限' }
    case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
      return { code: 'VSA_E_MEDIA_TYPE', message: '不支持的请求内容类型，请使用 application/json' }
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
    case 'FST_ERR_CTP_INVALID_JSON_BODY':
      return { code: 'VSA_E_BAD_JSON', message: '请求体不是合法的 JSON' }
    default:
      return { code: 'VSA_E_BAD_REQUEST', message: error.message ?? '请求不合法' }
  }
}

interface Live {
  readonly ctx: RequestContext
  readonly abort: AbortController
  status: number
  readonly cleanups: (() => void | Promise<void>)[]
}

/**
 * 把装配结果接到 Fastify 上：请求上下文、中间件、路由、统一错误与资源释放。
 * signal 是服务关闭信号：关闭时在途请求的 ctx.signal 一并取消。
 */
export function wire(fastify: FastifyLike, app: ServerApp, global: readonly Middleware[], routes: readonly ResolvedRoute[], shutdown: AbortSignal): void {
  const live = new WeakMap<object, Live>()

  const run = async (list: readonly Middleware[], request: LikeRequest): Promise<void> => {
    const state = live.get(request)
    if (!state) return
    for (const mw of list) await mw(state.ctx as RequestContext<undefined>)
  }

  fastify.addHook('onRequest', async (request, reply) => {
    const abort = new AbortController()
    const cleanups: (() => void | Promise<void>)[] = []
    const onShutdown = () => abort.abort(new Error('服务正在关闭'))
    shutdown.addEventListener('abort', onShutdown, { once: true })
    const state: Live = {
      abort,
      status: 200,
      cleanups,
      ctx: {
        app,
        requestId: request.id,
        method: request.method,
        url: request.url,
        get params() {
          return (request.params ?? {}) as Record<string, string>
        },
        get query() {
          return (request.query ?? {}) as Record<string, unknown>
        },
        headers: request.headers,
        get body() {
          return request.body
        },
        signal: abort.signal,
        state: {},
        status: (code) => {
          if (!Number.isInteger(code) || code < 100 || code > 599) throw new RangeError(`状态码必须是 100–599，收到 ${String(code)}`)
          state.status = code
        },
        onCleanup: (fn) => void cleanups.push(fn),
      },
    }
    live.set(request, state)
    reply.header('x-request-id', request.id)
    // 'close' 在正常完成与客户端断开时都会触发；没写完就关闭说明客户端走了，取消在途工作。
    reply.raw.once('close', () => {
      shutdown.removeEventListener('abort', onShutdown)
      if (!reply.raw.writableFinished) abort.abort(new Error('客户端已断开'))
      void (async () => {
        for (const fn of cleanups.splice(0).reverse()) {
          try {
            await fn()
          } catch (error) {
            request.log.error({ err: error, requestId: request.id }, '请求清理失败')
          }
        }
      })()
    })
    await run(global, request)
  })

  for (const route of routes) {
    fastify.route({
      method: route.method,
      url: route.url,
      ...(route.schema ? { schema: route.schema } : {}),
      ...(route.middleware.length ? { onRequest: async (request: LikeRequest) => run(route.middleware, request) } : {}),
      handler: async (request, reply) => {
        const state = live.get(request)
        if (!state) throw new Error('请求上下文缺失')
        const result = await route.handler(state.ctx)
        if (reply.sent) return reply
        if (result === undefined) return reply.code(state.status === 200 ? 204 : state.status).send()
        return reply.code(state.status).send(result)
      },
    })
  }

  fastify.setNotFoundHandler((request, reply) => reply.code(404).send({ code: 'VSA_E_NOT_FOUND', message: `接口不存在：${request.method} ${request.url.split('?')[0] ?? ''}`, requestId: request.id }))

  fastify.setErrorHandler((error, request, reply) => {
    const requestId = request.id
    reply.header('x-request-id', requestId)
    if (error instanceof HttpError) {
      return reply.code(error.status).send({
        code: error.code,
        message: error.message,
        ...(error.fields ? { fields: error.fields } : {}),
        ...(error.latest !== undefined ? { latest: error.latest } : {}),
        requestId,
      })
    }
    if (error.validation) return reply.code(400).send({ code: 'VSA_E_VALIDATION', message: '请求参数不合法', fields: validationFields(error), requestId })
    const status = error.statusCode ?? 500
    if (status >= 400 && status < 500) return reply.code(status).send({ ...clientMessage(error), requestId })
    // 5xx：细节只进日志，响应只给通用说明与请求标识，方便按标识查日志。
    request.log.error({ err: error, requestId }, '请求处理失败')
    if (!app.config.server.logger) console.error(`[vsa] ${requestId} ${request.method} ${request.url}`, error)
    return reply.code(500).send({ code: 'VSA_E_INTERNAL', message: '服务暂时不可用，请稍后重试', requestId })
  })
}
