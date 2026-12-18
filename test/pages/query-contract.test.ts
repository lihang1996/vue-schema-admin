/**
 * 查询层契约测试（development-plan T4.3，先于实现编写）。
 *
 * 这是"自研还是换 vue-query"的唯一判据：任何实现只要满足 QueryClient 接口并让本文件全绿即可替换，
 * 公开 API 不变。用例对应 technical-design §10.4 与 A01、A02、K05。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient, type QueryClient, type QueryFn, type QueryKey, type QueryState } from '../../app/pages/common/query'

interface Deferred<T> {
  promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** 可控的查询函数：记录每次调用的 signal，由测试决定何时返回。 */
function controlled<T>() {
  const calls: { key: QueryKey; signal: AbortSignal; d: Deferred<T> }[] = []
  const fn: QueryFn<T> = ({ key, signal }) => {
    const d = deferred<T>()
    calls.push({ key, signal, d })
    return d.promise
  }
  return { fn, calls }
}

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
}

function track<T>(client: QueryClient, key: QueryKey, fn: QueryFn<T>, options?: { enabled?: boolean; staleTime?: number }) {
  const states: QueryState<T>[] = []
  const observer = client.observe(key, fn, (state) => states.push(state), options)
  return { observer, states, last: () => states.at(-1) ?? observer.state }
}

const transient = Object.assign(new Error('网络中断'), { retryable: true })
const fatal = Object.assign(new Error('权限不足'), { retryable: false })

let client: QueryClient
beforeEach(() => {
  client = createQueryClient({ retryDelay: () => 0 })
})
afterEach(() => {
  client.dispose()
  vi.useRealTimers()
})

describe('键去重', () => {
  it('同键并发只调用一次，所有调用方得到同一结果', async () => {
    const { fn, calls } = controlled<number>()
    const a = client.fetch(['app', 'east', 1, 'product', 'list', { page: 1 }], fn)
    const b = client.fetch(['app', 'east', 1, 'product', 'list', { page: 1 }], fn)
    expect(calls).toHaveLength(1)
    calls[0]?.d.resolve(42)
    await expect(Promise.all([a, b])).resolves.toEqual([42, 42])
  })

  it('键规范化：对象属性顺序无关，数组顺序有关', async () => {
    const { fn, calls } = controlled<number>()
    void client.fetch(['k', { page: 1, size: 20 }], fn)
    void client.fetch(['k', { size: 20, page: 1 }], fn)
    void client.fetch(['k', { page: 1, size: 20 }, ['b', 'a']], fn)
    void client.fetch(['k', { page: 1, size: 20 }, ['a', 'b']], fn)
    expect(calls).toHaveLength(3)
  })

  it('观察者与 fetch 共享在途请求', async () => {
    const { fn, calls } = controlled<string>()
    const t = track(client, ['k'], fn)
    const direct = client.fetch(['k'], fn)
    expect(calls).toHaveLength(1)
    calls[0]?.d.resolve('ok')
    await expect(direct).resolves.toBe('ok')
    await flush()
    expect(t.last()).toMatchObject({ status: 'success', data: 'ok', fetching: false })
  })
})

describe('取消', () => {
  it('最后一个观察者退订时取消在途请求，迟到结果不写入缓存', async () => {
    const { fn, calls } = controlled<string>()
    const a = track(client, ['k'], fn)
    const b = track(client, ['k'], fn)
    a.observer.unsubscribe()
    expect(calls[0]?.signal.aborted).toBe(false)
    b.observer.unsubscribe()
    expect(calls[0]?.signal.aborted).toBe(true)
    calls[0]?.d.resolve('late')
    await flush()
    expect(client.getState(['k'])?.data).toBeUndefined()
  })

  it('主动取消不是错误：观察者不会进入 error 状态', async () => {
    const { fn, calls } = controlled<string>()
    const t = track(client, ['k'], fn)
    client.cancel(['k'])
    calls[0]?.d.reject(new DOMException('aborted', 'AbortError'))
    await flush()
    expect(t.states.some((s) => s.status === 'error')).toBe(false)
    expect(t.last().fetching).toBe(false)
  })

  it('fetch 调用方在取消时收到可识别的取消错误', async () => {
    const { fn } = controlled<string>()
    const p = client.fetch(['k'], fn)
    client.cancel(['k'])
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('迟到响应丢弃（A01）', () => {
  it('从 A 切到 B 后，A 的迟到响应不显示在 B 上', async () => {
    const { fn, calls } = controlled<string>()
    const a = track(client, ['app', 'east', 1, 'product'], fn)
    a.observer.unsubscribe()
    const b = track(client, ['app', 'south', 1, 'product'], fn)
    calls[1]?.d.resolve('south')
    calls[0]?.d.resolve('east')
    await flush()
    expect(b.states.map((s) => s.data).filter(Boolean)).toEqual(['south'])
    expect(client.getState(['app', 'east', 1, 'product'])?.data).toBeUndefined()
  })

  it('同一键失效后重新请求，旧请求即使后返回也不覆盖新结果', async () => {
    const { fn, calls } = controlled<string>()
    const t = track(client, ['k'], fn)
    client.invalidate(['k'])
    expect(calls).toHaveLength(2)
    expect(calls[0]?.signal.aborted).toBe(true)
    calls[1]?.d.resolve('new')
    calls[0]?.d.resolve('old')
    await flush()
    expect(t.last().data).toBe('new')
    expect(t.states.some((s) => s.data === 'old')).toBe(false)
  })
})

describe('分区（工作区、会话代次）', () => {
  it('按分区移除：取消该分区的在途请求并丢弃缓存，其他分区不受影响', async () => {
    const east = controlled<string>()
    const south = controlled<string>()
    track(client, ['app', 'east', 1, 'product'], east.fn)
    const s = track(client, ['app', 'south', 1, 'product'], south.fn)
    south.calls[0]?.d.resolve('south')
    await flush()
    client.remove(['app', 'east'])
    expect(east.calls[0]?.signal.aborted).toBe(true)
    east.calls[0]?.d.resolve('east')
    await flush()
    expect(client.getState(['app', 'east', 1, 'product'])).toBeUndefined()
    expect(s.last().data).toBe('south')
  })

  it('A02：换账号后同资源同 ID 从空状态开始，不闪现旧账号的数据', async () => {
    const { fn, calls } = controlled<string>()
    const old = track(client, ['app', 'east', 1, 'product', 'P-1'], fn)
    calls[0]?.d.resolve('张三看到的')
    await flush()
    old.observer.unsubscribe()
    client.remove((key) => key[0] === 'app' && key[2] === 1)
    const next = track(client, ['app', 'east', 2, 'product', 'P-1'], fn)
    expect(next.states.every((s) => s.data === undefined)).toBe(true)
    expect(next.last()).toMatchObject({ status: 'loading', data: undefined })
  })

  it('谓词过滤：只移除匹配的键（实例销毁不清空宿主其余缓存）', async () => {
    const { fn, calls } = controlled<string>()
    void client.fetch(['a', 1], fn)
    void client.fetch(['b', 1], fn)
    calls.forEach((c) => c.d.resolve('x'))
    await flush()
    client.remove((key) => key[0] === 'a')
    expect(client.getState(['a', 1])).toBeUndefined()
    expect(client.getState(['b', 1])?.data).toBe('x')
  })
})

describe('失效', () => {
  it('活跃观察者立即重查；不活跃的条目标记过期，下次观察时重查', async () => {
    const { fn, calls } = controlled<string>()
    const active = track(client, ['app', 'product', 'list', 1], fn)
    void client.fetch(['app', 'product', 'list', 2], fn)
    void client.fetch(['app', 'supplier', 'list', 1], fn)
    calls.forEach((c, i) => c.d.resolve(`v${i}`))
    await flush()
    client.invalidate(['app', 'product'])
    expect(calls).toHaveLength(4)
    calls[3]?.d.resolve('fresh')
    await flush()
    expect(active.last().data).toBe('fresh')
    expect(client.getState(['app', 'product', 'list', 2])?.stale).toBe(true)
    expect(client.getState(['app', 'supplier', 'list', 1])?.stale).toBe(false)
    track(client, ['app', 'product', 'list', 2], fn)
    expect(calls).toHaveLength(5)
  })

  it('有缓存时重查保留旧数据并标记 fetching（同范围暂留旧行）', async () => {
    const { fn, calls } = controlled<string>()
    void client.fetch(['k'], fn)
    calls[0]?.d.resolve('cached')
    await flush()
    const t = track(client, ['k'], fn, { staleTime: 0 })
    expect(t.last()).toMatchObject({ status: 'success', data: 'cached', fetching: true })
  })

  it('新鲜期内重新观察不发请求', async () => {
    const { fn, calls } = controlled<string>()
    void client.fetch(['k'], fn)
    calls[0]?.d.resolve('cached')
    await flush()
    track(client, ['k'], fn, { staleTime: 60_000 })
    expect(calls).toHaveLength(1)
  })
})

describe('错误与重试', () => {
  it('首次失败没有数据；刷新失败保留旧数据并带上错误', async () => {
    const { fn, calls } = controlled<string>()
    const t = track(client, ['k'], fn)
    calls[0]?.d.reject(fatal)
    await flush()
    expect(t.last()).toMatchObject({ status: 'error', data: undefined, error: fatal })
    void t.observer.refetch()
    calls[1]?.d.resolve('ok')
    await flush()
    void t.observer.refetch()
    calls[2]?.d.reject(fatal)
    await flush()
    expect(t.last()).toMatchObject({ status: 'error', data: 'ok', error: fatal })
    expect(t.last().updatedAt).not.toBeNull()
  })

  it('瞬时错误最多重试两次；不可重试的错误不重试', async () => {
    let attempts = 0
    const flaky: QueryFn<string> = () => {
      attempts += 1
      return Promise.reject(transient)
    }
    await expect(client.fetch(['flaky'], flaky)).rejects.toBe(transient)
    expect(attempts).toBe(3)
    attempts = 0
    await expect(client.fetch(['fatal'], () => ((attempts += 1), Promise.reject(fatal)))).rejects.toBe(fatal)
    expect(attempts).toBe(1)
  })

  it('遵守限流等待时间（retryAfterMs）', async () => {
    vi.useFakeTimers()
    const local = createQueryClient()
    const limited = Object.assign(new Error('请求太频繁'), { retryable: true, retryAfterMs: 5000 })
    let attempts = 0
    const p = local.fetch(['k'], () => ((attempts += 1), attempts === 1 ? Promise.reject(limited) : Promise.resolve('ok')))
    await vi.advanceTimersByTimeAsync(4999)
    expect(attempts).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(p).resolves.toBe('ok')
    local.dispose()
  })

  it('重试等待期间被取消，不再发起请求', async () => {
    vi.useFakeTimers()
    const local = createQueryClient({ retryDelay: () => 1000 })
    let attempts = 0
    const p = local.fetch(['k'], () => ((attempts += 1), Promise.reject(transient)))
    await vi.advanceTimersByTimeAsync(0)
    local.cancel(['k'])
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(attempts).toBe(1)
    local.dispose()
  })
})

describe('启用条件与资源释放', () => {
  it('enabled 为 false 时不请求（身份未决不取数），启用后请求一次', async () => {
    const { fn, calls } = controlled<string>()
    const t = track(client, ['k'], fn, { enabled: false })
    expect(calls).toHaveLength(0)
    expect(t.last()).toMatchObject({ status: 'idle', fetching: false })
    t.observer.setEnabled(true)
    t.observer.setEnabled(true)
    expect(calls).toHaveLength(1)
  })

  it('无观察者的条目超过保留时间后被回收', async () => {
    vi.useFakeTimers()
    const local = createQueryClient({ gcTime: 1000 })
    const t = track(local, ['k'], () => Promise.resolve('x'))
    await vi.advanceTimersByTimeAsync(0)
    t.observer.unsubscribe()
    await vi.advanceTimersByTimeAsync(999)
    expect(local.getState(['k'])?.data).toBe('x')
    await vi.advanceTimersByTimeAsync(1)
    expect(local.getState(['k'])).toBeUndefined()
    local.dispose()
  })

  it('dispose 取消全部在途请求并清理计时器', async () => {
    vi.useFakeTimers()
    const local = createQueryClient({ gcTime: 60_000 })
    const { fn, calls } = controlled<string>()
    const t = track(local, ['k'], fn)
    void local.fetch(['other'], () => Promise.resolve('x')).catch(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    local.dispose()
    expect(calls[0]?.signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    calls[0]?.d.resolve('late')
    await vi.advanceTimersByTimeAsync(0)
    expect(t.states.some((s) => s.data === 'late')).toBe(false)
  })

  it('退订后不再收到通知', async () => {
    const { fn, calls } = controlled<string>()
    const a = track(client, ['k'], fn)
    const b = track(client, ['k'], fn)
    a.observer.unsubscribe()
    const before = a.states.length
    calls[0]?.d.resolve('x')
    await flush()
    expect(a.states).toHaveLength(before)
    expect(b.last().data).toBe('x')
  })
})

it('共享详情键的面板关闭后，失效只调用仍启用的详情查询', async () => {
  const key = ['east', 'product', 'one', 'P-1001']
  const detail = track(client, key, async () => '最新详情')
  await flush()
  const panel = track(client, key, async () => '面板')
  await flush()
  panel.observer.unsubscribe()
  track(client, key, async () => '已禁用', { enabled: false })
  client.invalidate(['east', 'product'])
  await flush()
  expect(detail.last().data).toBe('最新详情')
})
