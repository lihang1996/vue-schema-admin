/**
 * 请求与身份（T4.2，A05、K05）：默认客户端与宿主客户端两种接法下的取消、并发过期、204、断网。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNotifier } from '../../app/pages/common/notify'
import { classifyError, createRequestClient, type AuthHooks, type RequestError } from '../../app/pages/common/request'

type Handler = (url: string, init: RequestInit) => Promise<Response> | Response

function fakeFetch(handler: Handler) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const options = init ?? {}
    calls.push({ url, init: options })
    return Promise.resolve(handler(url, options))
  })
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

function header(init: RequestInit | undefined, name: string): string | undefined {
  return (init?.headers as Record<string, string> | undefined)?.[name]
}

afterEach(() => vi.useRealTimers())

describe('默认客户端', () => {
  it('拼接基址与查询参数，附带请求标识与凭证头', async () => {
    const { fetch, calls } = fakeFetch(() => json({ ok: 1 }))
    const request = createRequestClient({ baseURL: '/api/', timeout: 1000, fetch, auth: { headers: () => ({ authorization: 'Bearer t1' }) } })
    await expect(request({ url: 'products', query: { page: 2, status: ['a', 'b'], q: null } })).resolves.toEqual({ ok: 1 })
    expect(calls[0]?.url).toBe('/api/products?page=2&status=a&status=b')
    expect(header(calls[0]?.init, 'x-request-id')).toMatch(/^req_/)
    expect(header(calls[0]?.init, 'authorization')).toBe('Bearer t1')
    expect(header(calls[0]?.init, 'x-operation-id')).toBeUndefined()
  })

  it('204 与空响应体返回 undefined；写入带操作标识', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(null, { status: 204 }))
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch })
    await expect(request({ method: 'DELETE', url: '/api/products/1' })).resolves.toBeUndefined()
    expect(header(calls[0]?.init, 'x-operation-id')).toMatch(/^op_/)
  })

  it('成功状态但 JSON 损坏：协议错误，而不是当作空数据', async () => {
    const { fetch } = fakeFetch(() => new Response('{"rows": [', { status: 200, headers: { 'content-type': 'application/json' } }))
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch })
    await expect(request({ url: '/x' })).rejects.toMatchObject({ kind: 'protocol' })
  })

  it('按状态分类错误；不向用户展示服务端原始报错', async () => {
    const cases: [number, string, boolean][] = [
      [403, 'forbidden', false],
      [404, 'not-found', false],
      [409, 'conflict', false],
      [412, 'conflict', false],
      [422, 'validation', false],
      [503, 'server', true],
    ]
    for (const [status, kind, retryable] of cases) {
      const { fetch } = fakeFetch(() => json({ message: 'NullPointerException at Foo.java:42', fields: [{ path: 'price', message: '超出范围' }] }, status))
      const request = createRequestClient({ baseURL: '', timeout: 1000, fetch })
      const error = (await request({ url: '/x' }).catch((e: unknown) => e)) as RequestError
      expect(error).toMatchObject({ kind, status, retryable })
      expect(error.message).not.toContain('NullPointer')
      if (kind === 'validation') expect(error.fields).toEqual([{ path: 'price', message: '超出范围' }])
    }
  })

  it('429 带等待时间，供查询层遵守', async () => {
    const { fetch } = fakeFetch(() => json({}, 429, { 'retry-after': '3' }))
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch })
    await expect(request({ url: '/x' })).rejects.toMatchObject({ kind: 'rate-limited', retryable: true, retryAfterMs: 3000 })
  })

  it('断网：读取可重试；写入标记为结果未知且不可重试（不重放）', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch })
    await expect(request({ url: '/x' })).rejects.toMatchObject({ kind: 'network', retryable: true })
    await expect(request({ method: 'POST', url: '/x', body: { a: 1 } })).rejects.toMatchObject({ kind: 'unknown-result', retryable: false })
    expect(calls).toHaveLength(2)
  })

  it('超时：读取归为 timeout', async () => {
    vi.useFakeTimers()
    const fetch = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as typeof globalThis.fetch
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch })
    const p = request({ url: '/slow' }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await p).toMatchObject({ kind: 'timeout' })
  })

  it('取消：以 AbortError 结束，提示队列不出现任何提示', async () => {
    const controller = new AbortController()
    const fetch = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as typeof globalThis.fetch
    const request = createRequestClient({ baseURL: '', timeout: 10_000, fetch })
    const p = request({ url: '/x', signal: controller.signal }).catch((e: unknown) => e)
    controller.abort()
    const error = await p
    expect(classifyError(error)).toBe('canceled')
    const notifier = createNotifier()
    expect(notifier.error(error)).toBe(false)
    expect(notifier.notices).toHaveLength(0)
  })
})

describe('并发过期（A05）', () => {
  function server() {
    let token = 'old'
    let refreshes = 0
    const writes: string[] = []
    const { fetch, calls } = fakeFetch((url, init) => {
      if (header(init, 'authorization') !== `Bearer ${token}`) return json({}, 401)
      if (init.method === 'POST') writes.push(url)
      return json({ url })
    })
    const auth: AuthHooks & { expired: number } = {
      expired: 0,
      headers: () => ({ authorization: `Bearer ${token === 'new' ? 'new' : 'old'}` }),
      refresh: async () => {
        refreshes += 1
        await new Promise((r) => setTimeout(r, 5))
        token = 'new'
        return true
      },
      onExpired() {
        this.expired += 1
      },
    }
    return { fetch, calls, auth, refreshes: () => refreshes, writes, rotate: () => (token = 'rotated') }
  }

  it('三个读取同时 401：只续期一次，各自用新凭证重试成功', async () => {
    const s = server()
    s.rotate()
    // 服务端只认 new；客户端此时持有 old
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch: s.fetch, auth: s.auth })
    const results = await Promise.all(['/a', '/b', '/c'].map((url) => request({ url })))
    expect(results).toEqual([{ url: '/a' }, { url: '/b' }, { url: '/c' }])
    expect(s.refreshes()).toBe(1)
  })

  it('非幂等写入遇到 401：续期但不重放，提示重新提交', async () => {
    const s = server()
    s.rotate()
    const request = createRequestClient({ baseURL: '', timeout: 1000, fetch: s.fetch, auth: s.auth })
    await expect(request({ method: 'POST', url: '/orders', body: {} })).rejects.toMatchObject({ kind: 'unauthorized', message: '登录已续期，请重新提交' })
    expect(s.refreshes()).toBe(1)
    expect(s.writes).toEqual([])
    expect(s.calls.filter((c) => c.init.method === 'POST')).toHaveLength(1)
  })

  it('续期失败：并发请求只通知一次过期，只提示一次', async () => {
    const { fetch } = fakeFetch(() => json({}, 401))
    let refreshes = 0
    let expired = 0
    const request = createRequestClient({
      baseURL: '',
      timeout: 1000,
      fetch,
      auth: { refresh: () => ((refreshes += 1), Promise.resolve(false)), onExpired: () => (expired += 1) },
    })
    const errors = await Promise.all(['/a', '/b', '/c'].map((url) => request({ url }).catch((e: unknown) => e)))
    expect(refreshes).toBe(1)
    expect(expired).toBe(1)
    const notifier = createNotifier()
    expect(errors.map((e) => notifier.error(e))).toEqual([true, false, false])
    expect(notifier.notices).toHaveLength(1)
    notifier.dispose()
  })
})

describe('宿主客户端', () => {
  it('宿主负责登录过期的提示：框架不重复提示，其他错误照常分类', () => {
    const notifier = createNotifier({ hostOwned: ['unauthorized'] })
    const axiosLike = Object.assign(new Error('Request failed with status code 401'), { response: { status: 401 } })
    expect(classifyError(axiosLike)).toBe('unauthorized')
    expect(notifier.error(axiosLike)).toBe(false)
    const forbidden = Object.assign(new Error('x'), { status: 403 })
    expect(classifyError(forbidden)).toBe('forbidden')
    expect(notifier.error(forbidden)).toBe(true)
    expect(notifier.notices[0]?.text).toBe('操作失败，请重试')
    notifier.dispose()
  })

  it('宿主客户端的取消与断网同样识别', () => {
    expect(classifyError(new DOMException('x', 'AbortError'))).toBe('canceled')
    expect(classifyError(new TypeError('Failed to fetch'))).toBe('network')
  })
})
