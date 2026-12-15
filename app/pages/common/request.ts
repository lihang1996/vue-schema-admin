/**
 * 请求客户端（technical-design §10.2、§10.5）：每个实例一个，负责基址、请求标识、超时、取消、
 * 空响应、错误分类与身份续期。读取的重试由查询层负责，这里只给出 retryable 与 retryAfterMs。
 *
 * 宿主自带请求客户端时（createAdminApp 的 request 选项），续期与提示由宿主负责，框架只做分类。
 */
import { createId } from './context'

export type RequestErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'validation'
  | 'rate-limited'
  | 'network'
  | 'timeout'
  | 'server'
  | 'protocol'
  /** 写入在超时或断网时结果未知：绝不自动重放，交给页面标记并核实。 */
  | 'unknown-result'
  | 'unknown'

export interface FieldError {
  readonly path: string
  readonly message: string
}

const MESSAGES: Readonly<Record<RequestErrorKind, string>> = {
  unauthorized: '登录已过期，请重新登录',
  forbidden: '没有权限执行这个操作',
  'not-found': '记录不存在或已被删除',
  conflict: '数据已被其他人修改，请刷新后再试',
  validation: '提交的内容有误，请检查标出的字段',
  'rate-limited': '操作太频繁，请稍后再试',
  network: '网络连接中断，请检查网络后重试',
  timeout: '服务器响应超时，请重试',
  server: '服务暂时不可用，请稍后重试',
  protocol: '服务返回的数据格式不正确',
  'unknown-result': '操作结果尚未确认，请核实后再决定是否重试',
  unknown: '请求失败，请重试',
}

/** 分类后的请求错误。message 面向用户，不含服务端堆栈或原始报错；原始内容在 detail 里供排查。 */
export class RequestError extends Error {
  override readonly name = 'RequestError'
  readonly kind: RequestErrorKind
  readonly status: number | null
  readonly requestId: string
  readonly operation: string | null
  readonly retryable: boolean
  readonly retryAfterMs: number | null
  readonly fields: readonly FieldError[]
  readonly detail: unknown

  constructor(init: {
    kind: RequestErrorKind
    status?: number | null
    requestId: string
    operation?: string | null
    retryable?: boolean
    retryAfterMs?: number | null
    fields?: readonly FieldError[]
    detail?: unknown
    message?: string
  }) {
    super(init.message ?? MESSAGES[init.kind])
    this.kind = init.kind
    this.status = init.status ?? null
    this.requestId = init.requestId
    this.operation = init.operation ?? null
    this.retryable = init.retryable ?? false
    this.retryAfterMs = init.retryAfterMs ?? null
    this.fields = init.fields ?? []
    this.detail = init.detail
  }
}

export type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[]

export interface RequestOptions {
  readonly method?: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** 相对基址的路径，或完整地址。 */
  readonly url: string
  /** 查询参数；null 与 undefined 省略，数组展开为同名多值。 */
  readonly query?: Readonly<Record<string, QueryValue>>
  /** JSON 请求体。 */
  readonly body?: unknown
  readonly headers?: Readonly<Record<string, string>>
  /** 传 ProviderContext.signal：页面离开、条件变化、切换工作区时取消。 */
  readonly signal?: AbortSignal
  /** 写入的操作标识，放进 x-operation-id，供服务端去重与回执查询。 */
  readonly operation?: string
  /** 覆盖实例默认超时（毫秒）。 */
  readonly timeout?: number
}

export type RequestFn = <T = unknown>(options: RequestOptions) => Promise<T>

export interface AuthHooks {
  /** 发送前读取凭证头；凭证不进入配置、查询键与偏好。 */
  headers?(): Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>
  /** 续期；返回 true 表示已获得新凭证。并发的 401 只触发一次。 */
  refresh?(): Promise<boolean>
  /** 续期失败或无法续期时调用一次，例如转到未登录状态。 */
  onExpired?(): void
}

export interface RequestClientOptions {
  /** 请求基址，例如 /api/ 或 https://api.example.com/v1/。 */
  readonly baseURL: string
  /** 默认超时（毫秒）。 */
  readonly timeout: number
  readonly auth?: AuthHooks
  readonly fetch?: typeof fetch
}

const IDEMPOTENT = new Set(['GET', 'HEAD'])

export function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

function joinURL(base: string, url: string, query: RequestOptions['query']): string {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) || url.startsWith('/')
  let full = absolute || !base ? url : `${base.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`
  if (!query) return full
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined) continue
    if (Array.isArray(value)) for (const item of value as readonly (string | number)[]) params.append(key, String(item))
    else params.append(key, String(value))
  }
  const text = params.toString()
  if (text) full += (full.includes('?') ? '&' : '?') + text
  return full
}

function retryAfter(header: string | null): number | null {
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(header)
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now())
}

function fieldErrors(body: unknown): FieldError[] {
  if (typeof body !== 'object' || body === null) return []
  const list = (body as { fields?: unknown; errors?: unknown }).fields ?? (body as { errors?: unknown }).errors
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return []
    const { path, field, message } = item as { path?: unknown; field?: unknown; message?: unknown }
    const at = typeof path === 'string' ? path : typeof field === 'string' ? field : null
    return at !== null && typeof message === 'string' ? [{ path: at, message }] : []
  })
}

function statusKind(status: number): RequestErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404 || status === 410) return 'not-found'
  if (status === 409 || status === 412) return 'conflict'
  if (status === 400 || status === 422) return 'validation'
  if (status === 429) return 'rate-limited'
  if (status >= 500) return 'server'
  return 'unknown'
}

async function readBody(response: Response): Promise<{ ok: true; value: unknown } | { ok: false }> {
  if (response.status === 204 || response.status === 205 || response.headers.get('content-length') === '0') return { ok: true, value: undefined }
  const text = await response.text()
  if (text === '') return { ok: true, value: undefined }
  const type = response.headers.get('content-type') ?? ''
  if (!type.includes('json')) return { ok: true, value: text }
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false }
  }
}

/**
 * 把任意错误归入一个分类：框架自己的 RequestError 原样返回；宿主客户端抛出的错误按 status 推断。
 *
 * @example
 * classifyError(axiosError) // 读取 error.response.status 或 error.status
 */
export function classifyError(error: unknown): RequestErrorKind | 'canceled' {
  if (isAbort(error)) return 'canceled'
  if (error instanceof RequestError) return error.kind
  if (typeof error === 'object' && error !== null) {
    const e = error as { status?: unknown; response?: { status?: unknown } }
    const status = typeof e.status === 'number' ? e.status : typeof e.response?.status === 'number' ? e.response.status : null
    if (status !== null) return statusKind(status)
  }
  if (error instanceof TypeError) return 'network'
  return 'unknown'
}

/**
 * 创建一个实例的请求客户端。
 *
 * @example
 * const request = createRequestClient({ baseURL: '/api/', timeout: 15000, auth })
 * const page = await request<{ items: Product[]; total: number }>({ url: 'products', query: { page: 1 }, signal })
 */
export function createRequestClient(options: RequestClientOptions): RequestFn {
  const doFetch = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init))
  let refreshing: Promise<boolean> | null = null
  let expiredNotified = false

  function refreshOnce(): Promise<boolean> {
    const refresh = options.auth?.refresh
    if (!refresh) return Promise.resolve(false)
    refreshing ??= refresh()
      .catch(() => false)
      .finally(() => {
        // 让同一轮里稍晚到达的 401 仍共享这次结果。
        setTimeout(() => (refreshing = null), 0)
      })
    return refreshing
  }

  function expired(): void {
    if (expiredNotified) return
    expiredNotified = true
    options.auth?.onExpired?.()
    setTimeout(() => (expiredNotified = false), 0)
  }

  async function send<T>(req: RequestOptions, attempt: number): Promise<T> {
    const method = req.method ?? 'GET'
    const idempotent = IDEMPOTENT.has(method)
    const requestId = createId('req')
    const operation = req.operation ?? (idempotent ? null : createId('op'))
    const timeoutController = new AbortController()
    const timeoutMs = req.timeout ?? options.timeout
    const timer = setTimeout(() => timeoutController.abort(), timeoutMs)
    const signal = req.signal ? AbortSignal.any([req.signal, timeoutController.signal]) : timeoutController.signal
    const fail = (init: Omit<ConstructorParameters<typeof RequestError>[0], 'requestId' | 'operation'>) => new RequestError({ ...init, requestId, operation })

    try {
      const headers: Record<string, string> = { accept: 'application/json', 'x-request-id': requestId, ...(await options.auth?.headers?.()), ...req.headers }
      if (operation) headers['x-operation-id'] = operation
      if (req.body !== undefined) headers['content-type'] = 'application/json'
      if (req.signal?.aborted) throw new DOMException('请求已取消', 'AbortError')

      let response: Response
      try {
        response = await doFetch(joinURL(options.baseURL, req.url, req.query), {
          method,
          headers,
          signal,
          ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
        })
      } catch (error) {
        if (req.signal?.aborted) throw new DOMException('请求已取消', 'AbortError')
        const timedOut = timeoutController.signal.aborted
        if (!idempotent) throw fail({ kind: 'unknown-result', detail: error })
        throw fail({ kind: timedOut ? 'timeout' : 'network', retryable: true, detail: error })
      }

      if (response.status === 401) {
        if (attempt === 0 && (await refreshOnce())) {
          // 非幂等写入不重放：续期成功后由用户重新提交。
          if (idempotent) return await send<T>(req, attempt + 1)
          throw fail({ kind: 'unauthorized', status: 401, message: '登录已续期，请重新提交' })
        }
        expired()
        throw fail({ kind: 'unauthorized', status: 401 })
      }

      let body: Awaited<ReturnType<typeof readBody>>
      try {
        body = await readBody(response)
      } catch (error) {
        if (req.signal?.aborted) throw new DOMException('请求已取消', 'AbortError')
        throw fail({ kind: idempotent ? 'network' : 'unknown-result', status: response.status, retryable: idempotent, detail: error })
      }
      if (response.ok) {
        if (!body.ok) throw fail({ kind: 'protocol', status: response.status })
        return body.value as T
      }
      const kind = statusKind(response.status)
      const detail = body.ok ? body.value : undefined
      throw fail({
        kind,
        status: response.status,
        retryable: idempotent && (kind === 'server' || kind === 'rate-limited'),
        retryAfterMs: kind === 'rate-limited' ? retryAfter(response.headers.get('retry-after')) : null,
        fields: kind === 'validation' ? fieldErrors(detail) : [],
        detail,
      })
    } finally {
      clearTimeout(timer)
    }
  }

  return <T>(req: RequestOptions) => send<T>(req, 0)
}
