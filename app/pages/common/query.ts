/**
 * 查询层（technical-design §10.4）：键去重、取消、失效、迟到响应丢弃、按分区移除、瞬时错误重试。
 *
 * 不依赖 Vue，可在多个实例间共享（宿主传入同一个客户端时按 appId 分区）。
 * 行为由 test/pages/query-contract.test.ts 锁定：换成任何其他实现都必须让该文件全绿。
 *
 * 约定：查询键的前几段依次为 应用、工作区、会话代次、资源、操作，其后是规范化查询，
 * 这样切换工作区或身份时可以按前缀整体移除。
 */

export type QueryKey = readonly unknown[]

export type QueryFn<T> = (ctx: { readonly key: QueryKey; readonly signal: AbortSignal }) => Promise<T>

/** 前缀（逐段相等）或谓词。 */
export type QueryFilter = QueryKey | ((key: QueryKey) => boolean)

export interface QueryState<T> {
  /** idle：未请求；loading：首次请求中；success：有数据；error：最近一次请求失败（data 可能仍是旧数据）。 */
  readonly status: 'idle' | 'loading' | 'success' | 'error'
  readonly data: T | undefined
  readonly error: unknown
  /** 有请求在途（包括有旧数据时的后台刷新）。 */
  readonly fetching: boolean
  /** 最近一次成功的时间戳。 */
  readonly updatedAt: number | null
  /** 已被失效，下次观察时重新请求。 */
  readonly stale: boolean
}

export interface ObserveOptions {
  /** false 时只登记不请求，例如身份未决时。默认 true。 */
  readonly enabled?: boolean
  /** 数据在多少毫秒内视为新鲜、无需重查。默认 0：每次观察都重新检查。 */
  readonly staleTime?: number
}

export interface QueryObserver<T> {
  readonly state: QueryState<T>
  /** 重新请求；在途时复用在途请求。错误不会抛出，从 state 读取。 */
  refetch(): Promise<void>
  setEnabled(enabled: boolean): void
  unsubscribe(): void
}

export interface QueryClient {
  /** 请求一次；同键在途时复用。被取消时以 name 为 AbortError 的错误拒绝。 */
  fetch<T>(key: QueryKey, fn: QueryFn<T>): Promise<T>
  observe<T>(key: QueryKey, fn: QueryFn<T>, listener: (state: QueryState<T>) => void, options?: ObserveOptions): QueryObserver<T>
  /** 标记过期：有观察者的立即重查，其余在下次观察时重查。在途的旧请求被取消，其结果丢弃。 */
  invalidate(filter: QueryFilter): void
  /** 取消在途请求，保留已有数据。 */
  cancel(filter: QueryFilter): void
  /** 取消并丢弃：用于切换工作区、换账号、实例销毁。 */
  remove(filter: QueryFilter): void
  getState<T>(key: QueryKey): QueryState<T> | undefined
  /** 取消全部请求、清理全部计时器。 */
  dispose(): void
}

export interface QueryClientOptions {
  /** 无观察者的条目保留多久，默认 5 分钟。 */
  readonly gcTime?: number
  /** 第 n 次（从 0 起）重试前等待的毫秒数；错误带 retryAfterMs 时以它为准。默认 500、1000。 */
  readonly retryDelay?: (failureCount: number) => number
  /** 最多重试次数，默认 2。只有错误带 retryable: true 时才重试。 */
  readonly maxRetries?: number
}

interface Inflight {
  readonly id: number
  readonly controller: AbortController
  readonly promise: Promise<unknown>
}

interface Entry {
  readonly key: QueryKey
  readonly hash: string
  state: QueryState<unknown>
  inflight: Inflight | null
  readonly observers: Set<Observer>
  /** 直接调用 fetch 且尚未拿到结果的调用方数量。 */
  waiters: number
  gcTimer: ReturnType<typeof setTimeout> | null
}

interface Observer {
  readonly fn: QueryFn<unknown>
  enabled: boolean
  active: boolean
  readonly listener: (state: QueryState<unknown>) => void
}

const IDLE: QueryState<unknown> = { status: 'idle', data: undefined, error: undefined, fetching: false, updatedAt: null, stale: false }

/** 稳定序列化：对象按键名排序，数组保持顺序。 */
export function hashKey(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v === undefined) return '__undefined__'
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sorted: Record<string, unknown> = {}
      for (const k of Object.keys(v).sort()) sorted[k] = (v as Record<string, unknown>)[k]
      return sorted
    }
    return v
  })
}

function matches(key: QueryKey, filter: QueryFilter): boolean {
  if (typeof filter === 'function') return filter(key)
  if (filter.length > key.length) return false
  return filter.every((part, index) => hashKey(part) === hashKey(key[index]))
}

/** 取消错误：与 fetch 的 AbortError 同名，调用方用 isCanceled 判断。 */
export function abortError(): Error {
  return new DOMException('请求已取消', 'AbortError')
}

export function isCanceled(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

function retryInfo(error: unknown): { retryable: boolean; after: number | null } {
  if (typeof error !== 'object' || error === null) return { retryable: false, after: null }
  const { retryable, retryAfterMs } = error as { retryable?: unknown; retryAfterMs?: unknown }
  return { retryable: retryable === true, after: typeof retryAfterMs === 'number' && retryAfterMs >= 0 ? retryAfterMs : null }
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError())
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(signal.aborted ? abortError() : error)
      },
    )
  })
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError())
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * @example
 * const client = createQueryClient()
 * const observer = client.observe([appId, workspace, gen, 'product', 'list', { page }], ({ signal }) => provider.list(query, { signal }), render)
 * // 切换工作区：
 * client.remove([appId, oldWorkspace])
 */
export function createQueryClient(options: QueryClientOptions = {}): QueryClient {
  const gcTime = options.gcTime ?? 5 * 60_000
  const retryDelay = options.retryDelay ?? ((n: number) => 500 * 2 ** n)
  const maxRetries = options.maxRetries ?? 2
  const entries = new Map<string, Entry>()
  let seq = 0
  let disposed = false

  const live = (entry: Entry) => entries.get(entry.hash) === entry

  function update(entry: Entry, patch: Partial<QueryState<unknown>>): void {
    entry.state = { ...entry.state, ...patch }
    for (const observer of [...entry.observers]) if (observer.active) observer.listener(entry.state)
  }

  function settledStatus(state: QueryState<unknown>): QueryState<unknown>['status'] {
    if (state.error !== undefined) return 'error'
    return state.updatedAt !== null ? 'success' : 'idle'
  }

  function ensure(key: QueryKey): Entry {
    if (disposed) throw new Error('[vsa] 查询客户端已释放')
    const hash = hashKey(key)
    let entry = entries.get(hash)
    if (!entry) {
      entry = { key, hash, state: IDLE, inflight: null, observers: new Set(), waiters: 0, gcTimer: null }
      entries.set(hash, entry)
    }
    if (entry.gcTimer) {
      clearTimeout(entry.gcTimer)
      entry.gcTimer = null
    }
    return entry
  }

  function scheduleGc(entry: Entry): void {
    if (entry.observers.size > 0 || entry.waiters > 0 || entry.inflight || entry.gcTimer || !live(entry)) return
    entry.gcTimer = setTimeout(() => {
      entry.gcTimer = null
      if (entry.observers.size === 0 && entry.waiters === 0 && !entry.inflight && live(entry)) entries.delete(entry.hash)
    }, gcTime)
  }

  function abortInflight(entry: Entry): void {
    const inflight = entry.inflight
    if (!inflight) return
    entry.inflight = null
    inflight.controller.abort()
  }

  function start(entry: Entry, fn: QueryFn<unknown>): Promise<unknown> {
    if (entry.inflight) return entry.inflight.promise
    const id = (seq += 1)
    const controller = new AbortController()
    const { signal } = controller
    const run = async (): Promise<unknown> => {
      for (let failures = 0; ; failures += 1) {
        try {
          return await raceAbort(fn({ key: entry.key, signal }), signal)
        } catch (error) {
          if (signal.aborted || isCanceled(error)) throw abortError()
          const info = retryInfo(error)
          if (!info.retryable || failures >= maxRetries) throw error
          await sleep(info.after ?? retryDelay(failures), signal)
        }
      }
    }
    const owns = () => live(entry) && entry.inflight?.id === id
    const promise = run().then(
      (data) => {
        if (!owns()) return data
        entry.inflight = null
        update(entry, { status: 'success', data, error: undefined, fetching: false, updatedAt: Date.now(), stale: false })
        scheduleGc(entry)
        return data
      },
      (error: unknown) => {
        if (owns()) {
          entry.inflight = null
          if (isCanceled(error)) update(entry, { fetching: false, status: settledStatus(entry.state) })
          else update(entry, { status: 'error', error, fetching: false })
          scheduleGc(entry)
        }
        throw isCanceled(error) ? abortError() : error
      },
    )
    // 观察者触发的请求没有人接收拒绝，这里兜底，错误从 state 读取。
    promise.catch(() => undefined)
    entry.inflight = { id, controller, promise }
    update(entry, { fetching: true, status: entry.state.updatedAt === null ? 'loading' : entry.state.status === 'error' ? 'error' : 'success' })
    return promise
  }

  function each(filter: QueryFilter, action: (entry: Entry) => void): void {
    for (const entry of [...entries.values()]) if (matches(entry.key, filter)) action(entry)
  }

  function cancelEntry(entry: Entry): void {
    if (!entry.inflight) return
    abortInflight(entry)
    update(entry, { fetching: false, status: settledStatus(entry.state) })
  }

  return {
    fetch<T>(key: QueryKey, fn: QueryFn<T>): Promise<T> {
      const entry = ensure(key)
      entry.waiters += 1
      const done = () => {
        entry.waiters -= 1
        scheduleGc(entry)
      }
      const promise = start(entry, fn) as Promise<T>
      promise.then(done, done)
      return promise
    },

    observe<T>(key: QueryKey, fn: QueryFn<T>, listener: (state: QueryState<T>) => void, opts: ObserveOptions = {}): QueryObserver<T> {
      const entry = ensure(key)
      const staleTime = opts.staleTime ?? 0
      const observer: Observer = { fn, enabled: opts.enabled ?? true, active: true, listener: listener as (state: QueryState<unknown>) => void }
      entry.observers.add(observer)
      const maybeFetch = () => {
        if (!observer.enabled || entry.inflight || !live(entry)) return
        const { updatedAt, stale } = entry.state
        if (updatedAt === null || stale || Date.now() - updatedAt >= staleTime) void start(entry, fn)
      }
      maybeFetch()
      return {
        get state() {
          return entry.state as QueryState<T>
        },
        async refetch() {
          if (!observer.active || !live(entry)) return
          await start(entry, fn).catch(() => undefined)
        },
        setEnabled(enabled) {
          if (observer.enabled === enabled) return
          observer.enabled = enabled
          maybeFetch()
        },
        unsubscribe() {
          if (!observer.active) return
          observer.active = false
          entry.observers.delete(observer)
          if (entry.observers.size === 0 && entry.waiters === 0) cancelEntry(entry)
          scheduleGc(entry)
        },
      }
    },

    invalidate(filter) {
      each(filter, (entry) => {
        abortInflight(entry)
        entry.state = { ...entry.state, stale: true, fetching: false }
        // 同一键可能同时被详情和面板订阅，关闭面板后不能再调用它的闭包。
        const observer = [...entry.observers].find((o) => o.enabled)
        if (observer) void start(entry, observer.fn)
        else update(entry, {})
      })
    },

    cancel(filter) {
      each(filter, cancelEntry)
    },

    remove(filter) {
      each(filter, (entry) => {
        abortInflight(entry)
        if (entry.gcTimer) clearTimeout(entry.gcTimer)
        entries.delete(entry.hash)
      })
    },

    getState<T>(key: QueryKey) {
      return entries.get(hashKey(key))?.state as QueryState<T> | undefined
    },

    dispose() {
      disposed = true
      for (const entry of entries.values()) {
        abortInflight(entry)
        if (entry.gcTimer) clearTimeout(entry.gcTimer)
        for (const observer of entry.observers) observer.active = false
      }
      entries.clear()
    },
  }
}
