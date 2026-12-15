/**
 * 会话与工作区（T4.1、T4.4）：身份就绪前不可取数、切区六步、换账号、登录过期。
 */
import { describe, expect, it } from 'vitest'
import type { SessionInfo, SessionSource } from '../../app/pages/common/auth'
import { createQueryClient } from '../../app/pages/common/query'
import { createSessionStore } from '../../app/pages/store/session'

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
}

const workspaces = [
  { id: 'east', label: '华东' },
  { id: 'south', label: '华南' },
]

function info(user: string, workspace: string, abilities: string[]): SessionInfo {
  return { user: { id: user, name: user }, abilities, workspaces, workspace }
}

function setup(overrides: Partial<SessionSource> = {}) {
  const queries = createQueryClient()
  let pendingSwitch: { resolve(v: SessionInfo): void; reject(e: unknown): void } | null = null
  const source: SessionSource = {
    load: () => Promise.resolve(info('u1', 'east', ['product.view', 'supplier.view'])),
    switchWorkspace: (id) =>
      new Promise<SessionInfo>((resolve, reject) => {
        pendingSwitch = { resolve, reject }
        void id
      }),
    ...overrides,
  }
  const store = createSessionStore({ appId: 'app1', source, queries })
  return { store, queries, settleSwitch: () => pendingSwitch }
}

describe('身份就绪', () => {
  it('load 完成前为 pending，不可取数；完成后 ready', async () => {
    const { store } = setup()
    const started = store.start()
    expect(store.state.status).toBe('pending')
    expect(store.active).toBe(false)
    await started
    expect(store.active).toBe(true)
    expect(store.partition()).toEqual(['app1', 'east', 1])
    expect(store.can('product.view')).toBe(true)
    expect(store.can('product.price.write')).toBe(false)
  })

  it('未接入身份：直接就绪，不做前端裁剪', () => {
    const store = createSessionStore({ appId: 'a', source: null, queries: createQueryClient() })
    expect(store.active).toBe(true)
    expect(store.can('anything')).toBe(true)
    expect(store.partition()).toEqual(['a', '-', 1])
  })

  it('未登录与格式错误的会话分别进入 anonymous 与 error', async () => {
    const anonymous = setup({ load: () => Promise.resolve(null) })
    await anonymous.store.start()
    expect(anonymous.store.state.status).toBe('anonymous')
    const broken = setup({ load: () => Promise.resolve({ user: { id: 'x' } } as unknown as SessionInfo) })
    await broken.store.start()
    expect(broken.store.state.status).toBe('error')
    expect(String(broken.store.state.error)).toContain('user.id 或 user.name')
  })

  it('A02：换账号后代次递增并丢弃旧账号缓存', async () => {
    let user = 'u1'
    const { store, queries } = setup({ load: () => Promise.resolve(info(user, 'east', ['*'])) })
    await store.start()
    await queries.fetch([...store.partition(), 'product', 'get', 'P-1'], () => Promise.resolve('张三看到的'))
    user = 'u2'
    await store.reload()
    expect(store.state.generation).toBe(2)
    expect(queries.getState(['app1', 'east', 1, 'product', 'get', 'P-1'])).toBeUndefined()
  })

  it('登录过期：丢弃缓存、代次递增、不可取数', async () => {
    const { store, queries } = setup()
    await store.start()
    void queries.fetch([...store.partition(), 'k'], () => new Promise(() => undefined)).catch(() => undefined)
    store.expire()
    expect(store.state.status).toBe('expired')
    expect(store.active).toBe(false)
    expect(queries.getState(['app1', 'east', 1, 'k'])).toBeUndefined()
  })
})

describe('切换工作区（六步）', () => {
  it('1. 有未保存更改且用户取消：保留原工作区的全部状态', async () => {
    const { store, queries } = setup()
    await store.start()
    await queries.fetch([...store.partition(), 'list'], () => Promise.resolve('east rows'))
    const release = store.guard(() => false)
    await expect(store.switchWorkspace('south')).resolves.toBe('canceled')
    expect(store.state).toMatchObject({ workspace: { id: 'east' }, generation: 1, switching: null })
    expect(queries.getState(['app1', 'east', 1, 'list'])?.data).toBe('east rows')
    release()
  })

  it('2–5. 切换中暂停取数；旧查询取消；宿主确认后按新能力生效（A01）', async () => {
    const { store, queries, settleSwitch } = setup()
    await store.start()
    let lateSignal: AbortSignal | null = null
    void queries.fetch([...store.partition(), 'list'], ({ signal }) => ((lateSignal = signal), new Promise(() => undefined))).catch(() => undefined)
    const switching = store.switchWorkspace('south')
    await flush()
    expect(store.active).toBe(false)
    expect(store.state.switching).toMatchObject({ phase: 'running', target: { id: 'south' } })
    expect((lateSignal as AbortSignal | null)?.aborted).toBe(true)
    expect(queries.getState(['app1', 'east', 1, 'list'])).toBeUndefined()
    settleSwitch()?.resolve(info('u1', 'south', ['product.view']))
    await expect(switching).resolves.toBe('switched')
    expect(store.state.workspace).toEqual({ id: 'south', label: '华南' })
    expect(store.partition()).toEqual(['app1', 'south', 2])
    expect(store.can('supplier.view')).toBe(false)
    expect(store.active).toBe(true)
  })

  it('6. 宿主拒绝：给出失败状态；可退回原工作区，也可重试', async () => {
    const { store, settleSwitch } = setup()
    await store.start()
    const first = store.switchWorkspace('south')
    await flush()
    settleSwitch()?.reject(new Error('没有华南的权限'))
    await expect(first).resolves.toBe('failed')
    expect(store.state.switching).toMatchObject({ phase: 'failed', from: { id: 'east' }, target: { id: 'south' } })
    expect(store.active).toBe(false)
    store.revertSwitch()
    expect(store.state).toMatchObject({ workspace: { id: 'east' }, switching: null })
    expect(store.active).toBe(true)
    expect(store.state.generation).toBe(3)

    const second = store.switchWorkspace('south')
    await flush()
    settleSwitch()?.reject(new Error('网络中断'))
    await second
    const retry = store.retrySwitch()
    await flush()
    settleSwitch()?.resolve(info('u1', 'south', ['*']))
    await expect(retry).resolves.toBe('switched')
    expect(store.state.workspace?.id).toBe('south')
  })

  it('宿主没有提供 switchWorkspace：只切换上下文，能力不变', async () => {
    const store = createSessionStore({ appId: 'app1', source: { load: () => Promise.resolve(info('u1', 'east', ['*'])) }, queries: createQueryClient() })
    await store.start()
    await expect(store.switchWorkspace('south')).resolves.toBe('switched')
    expect(store.state.workspace?.id).toBe('south')
    expect(store.can('supplier.view')).toBe(true)
  })

  it('切换进行中再次切换被忽略；切到不存在的工作区报错', async () => {
    const { store } = setup()
    await store.start()
    void store.switchWorkspace('south')
    await flush()
    await expect(store.switchWorkspace('east')).resolves.toBe('canceled')
    await expect(store.switchWorkspace('north')).rejects.toThrow('没有工作区 "north"')
  })
})
