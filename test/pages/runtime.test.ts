// @vitest-environment happy-dom
/**
 * 前端运行时集成（T4.1、T4.4、T4.5）：生命周期、权限与工作区、双实例。
 */
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routingOwners } from '../../app/pages/boot'
import type { SessionInfo, SessionSource } from '../../app/pages/common/auth'
import { createQueryClient } from '../../app/pages/common/query'
import { createAdminApp, type AdminApp, type AdminAppOptions } from '../../app/pages/index'
import type { DataProvider, ListQuery, ProviderContext } from '../../app/pages/provider'
import type { ResourceDef } from '../../core/types'
import { product, supplier } from '../fixtures/product'

const guardedSupplier: ResourceDef = { ...supplier, menu: { ...supplier.menu, ability: 'supplier.view' } }
const workspaces = [
  { id: 'east', label: '华东' },
  { id: 'south', label: '华南' },
]

function session(workspace: string, abilities: string[]): SessionInfo {
  return { user: { id: 'u1', name: '张三' }, abilities, workspaces, workspace }
}

function rowsFor(tag: string, n = 3) {
  return Array.from({ length: n }, (_, i) => ({ id: `${tag}-${i + 1}`, name: `${tag} 商品 ${i + 1}`, price: 100, stock: 1, status: 'active', featured: false, updatedAt: '2026-12-15T01:42:00Z' }))
}

type List = DataProvider['list']

function build(list: List, extra: Partial<AdminAppOptions> = {}, supplierList?: List): AdminApp {
  return createAdminApp({
    config: { title: '零售后台' },
    models: { '/model/product/model.ts': { default: product }, '/model/supplier/model.ts': { default: guardedSupplier } },
    providers: { '/app/api/product.ts': { default: { list } }, '/app/api/supplier.ts': { default: { list: supplierList ?? (async () => ({ rows: [], total: 0 })) } } },
    ...extra,
  })
}

const created: AdminApp[] = []
function mount(app: AdminApp, target = '#app'): AdminApp {
  created.push(app)
  return app.mount(target)
}

function at(path: string) {
  document.body.innerHTML = '<div id="app"></div><div id="left"></div><div id="right"></div>'
  window.history.replaceState({}, '', path)
}

const text = () => document.body.textContent ?? ''

afterEach(() => {
  for (const app of created.splice(0)) app.dispose()
  vi.restoreAllMocks()
})

describe('生命周期（T4.1）', () => {
  it('身份未决时不请求数据；身份就绪后请求一次', async () => {
    at('/products')
    let resolveSession: (info: SessionInfo) => void = () => undefined
    const list = vi.fn<List>(async () => ({ rows: rowsFor('E'), total: 3 }))
    const app = mount(build(list, { session: { load: () => new Promise((r) => (resolveSession = r)) } }))
    await app.router?.isReady()
    await flushPromises()
    expect(list).not.toHaveBeenCalled()
    expect(text()).toContain('正在确认登录状态')
    resolveSession(session('east', ['*']))
    await flushPromises()
    expect(list).toHaveBeenCalledTimes(1)
    const ctx = list.mock.calls[0]?.[1] as ProviderContext
    expect(ctx).toMatchObject({ workspace: 'east', generation: 1 })
    expect(typeof ctx.request).toBe('function')
    expect(text()).toContain('E 商品 1')
  })

  it('重复挂载被拒绝：同一实例、同一元素、两个独占地址的实例', async () => {
    at('/products')
    const list: List = async () => ({ rows: [], total: 0 })
    const a = mount(build(list))
    expect(() => a.mount('#left')).toThrow('已经挂载')
    expect(() => build(list)).toThrow('占用地址路径')
    const b = build(list, { urlKey: 'side' })
    created.push(b)
    expect(() => b.mount('#app')).toThrow('该元素上已挂载实例')
    a.dispose()
    expect(routingOwners().path).toBeNull()
    expect(() => created.push(build(list).mount('#app'))).not.toThrow()
  })

  it('销毁只释放自有资源：取消在途请求，宿主共享缓存里的其他键保留', async () => {
    at('/products')
    const shared = createQueryClient()
    await shared.fetch(['host', 'orders'], () => Promise.resolve('宿主的数据'))
    let signal: AbortSignal | null = null
    const list = vi.fn<List>((_q: ListQuery, ctx: ProviderContext) => ((signal = ctx.signal), new Promise(() => undefined)))
    const app = mount(build(list, { queryClient: shared }))
    await app.router?.isReady()
    await flushPromises()
    expect(list).toHaveBeenCalledTimes(1)
    app.dispose()
    app.dispose()
    expect((signal as AbortSignal | null)?.aborted).toBe(true)
    expect(shared.getState(['host', 'orders'])?.data).toBe('宿主的数据')
    expect(document.querySelector('#app')?.innerHTML).toBe('')
    expect(() => app.mount('#app')).toThrow('已释放')
    shared.dispose()
  })

  it('连续挂载卸载 30 次：监听与注册全部释放', async () => {
    at('/products')
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    for (let i = 0; i < 30; i += 1) {
      const app = build(async () => ({ rows: rowsFor('E'), total: 3 }), { urlKey: 'loop' }).mount('#left')
      await flushPromises()
      app.dispose()
    }
    const count = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === 'popstate').length
    expect(count(add)).toBe(30)
    expect(count(remove)).toBe(30)
    expect(routingOwners()).toEqual({ path: null, keys: [] })
  })

  it('会话来源写错时启动即报错并指明键名', () => {
    expect(() => build(async () => ({ rows: [], total: 0 }), { session: { laod: () => Promise.resolve(null) } as unknown as SessionSource })).toThrow('session 不支持键 "laod"')
  })
})

describe('权限与工作区（T4.4）', () => {
  it('A04：无权深链接显示拒绝页且不请求数据；菜单中不出现', async () => {
    at('/suppliers')
    const supplierList = vi.fn<List>(async () => ({ rows: [], total: 0 }))
    const app = mount(build(async () => ({ rows: [], total: 0 }), { session: { load: async () => session('east', ['product.view']) } }, supplierList))
    await app.router?.isReady()
    await flushPromises()
    expect(text()).toContain('没有权限查看供应商')
    expect(text()).toContain('supplier.view')
    expect(supplierList).not.toHaveBeenCalled()
    expect(document.querySelector('a[aria-label="供应商"]')).toBeNull()
  })

  it('A01：切到华南后，华东的迟到响应不显示', async () => {
    at('/products')
    const pending: Record<string, (rows: ReturnType<typeof rowsFor>) => void> = {}
    const list = vi.fn<List>((_q, ctx) => new Promise((resolve) => (pending[ctx.workspace ?? '-'] = (rows) => resolve({ rows, total: rows.length }))))
    const source: SessionSource = {
      load: async () => session('east', ['*']),
      switchWorkspace: async (id) => session(id, ['*']),
    }
    const app = mount(build(list, { session: source }))
    await app.router?.isReady()
    await flushPromises()
    expect(pending['east']).toBeDefined()
    await app.session?.switchWorkspace('south')
    await flushPromises()
    pending['south']?.(rowsFor('S'))
    await flushPromises()
    pending['east']?.(rowsFor('E'))
    await flushPromises()
    expect(text()).toContain('S 商品 1')
    expect(text()).not.toContain('E 商品 1')
    expect(document.querySelector('select')?.value).toBe('south')
  })

  it('切换后当前页面在新工作区不可见：回到第一个可见菜单并说明原因', async () => {
    at('/suppliers')
    const source: SessionSource = {
      load: async () => session('east', ['*']),
      switchWorkspace: async (id) => session(id, ['product.view']),
    }
    const app = mount(build(async () => ({ rows: rowsFor('S'), total: 3 }), { session: source }))
    await app.router?.isReady()
    await flushPromises()
    await app.session?.switchWorkspace('south')
    await flushPromises()
    expect(app.router?.currentRoute.value.path).toBe('/products')
    expect(text()).toContain('「供应商」在华南中不可用，已回到「商品」')
  })

  it('切换失败：说明原因，可退回原工作区', async () => {
    at('/products')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const source: SessionSource = {
      load: async () => session('east', ['*']),
      switchWorkspace: () => Promise.reject(new Error('没有华南的授权')),
    }
    const app = mount(build(async (_q, ctx) => ({ rows: rowsFor(ctx.workspace === 'east' ? 'E' : 'S'), total: 3 }), { session: source }))
    await app.router?.isReady()
    await flushPromises()
    await app.session?.switchWorkspace('south')
    await flushPromises()
    expect(text()).toContain('没能切换到「华南」：没有华南的授权')
    ;[...document.querySelectorAll('button')].find((b) => b.textContent?.includes('退回「华东」'))?.click()
    await flushPromises()
    expect(text()).not.toContain('没能切换')
    expect(text()).toContain('E 商品 1')
  })

  it('登录过期：清空页面数据并显示重新登录', async () => {
    at('/products')
    const login = vi.fn()
    const app = mount(build(async () => ({ rows: rowsFor('E'), total: 3 }), { session: { load: async () => session('east', ['*']), login } }))
    await app.router?.isReady()
    await flushPromises()
    expect(text()).toContain('E 商品 1')
    app.session?.expire()
    await flushPromises()
    expect(text()).toContain('登录已过期')
    expect(text()).not.toContain('E 商品 1')
    ;[...document.querySelectorAll('button')].find((b) => b.textContent === '重新登录')?.click()
    expect(login).toHaveBeenCalledOnce()
  })
})

describe('双实例（T4.5、N06）', () => {
  it('同页两个实例共享宿主查询客户端，各自的页码存进自己的参数，前进后退各自恢复，关闭一方不影响另一方', async () => {
    at('/crm')
    const shared = createQueryClient()
    const many = Array.from({ length: 25 }, (_, i) => rowsFor('X', 25)[i])
    const list: List = async (q) => ({ rows: many.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).filter((r) => r !== undefined), total: 25 })
    const left = mount(build(list, { urlKey: 'left', queryClient: shared }), '#left')
    const right = mount(build(list, { urlKey: 'right', queryClient: shared }), '#right')
    await left.router?.push('/products')
    await right.router?.push('/products')
    await flushPromises()
    expect(document.querySelector('#left nav[aria-label="主导航"]')).toBeNull()

    await left.router?.push('/products?page=2')
    await flushPromises()
    const params = () => new URL(window.location.href).searchParams
    expect(params().get('vsa.left')).toBe('/products?page=2')
    expect(params().get('vsa.right')).toBe('/products')
    expect(window.location.pathname).toBe('/crm')

    window.history.back()
    await new Promise((r) => setTimeout(r, 0))
    await flushPromises()
    expect(left.router?.currentRoute.value.fullPath).toBe('/products')
    expect(right.router?.currentRoute.value.fullPath).toBe('/products')

    left.dispose()
    await right.router?.push('/products?page=2')
    await flushPromises()
    expect(document.querySelector('#right')?.textContent).toContain('第 21–25 条，共 25 条')
    shared.dispose()
  })
})
