// @vitest-environment happy-dom
/**
 * 阶段 6 外壳与自动生成页：空白项目只加模型与接口（K01）、自定义页替换（C04）、嵌入卸载不影响宿主（P01）。
 */
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createAdminApp, useAdminPage, type AdminApp, type AdminAppOptions } from '../../app/pages/index'
import type { DataProvider, ListQuery, ProviderContext } from '../../app/pages/provider'
import type { ResourceDef } from '../../core/types'

const supplier = {
  id: 'supplier',
  label: '供应商',
  identity: 'code',
  provider: 'supplier',
  menu: { path: '/suppliers' },
  fields: [
    { id: 'code', kind: 'id', label: '编码' },
    { id: 'name', kind: 'text', label: '名称', filter: { op: 'contains' }, form: { required: true } },
    { id: 'contracted', kind: 'boolean', label: '签约' },
  ],
} as const satisfies ResourceDef

const board = {
  id: 'stock',
  label: '库存看板',
  identity: 'id',
  provider: 'stock',
  page: 'stock-board',
  menu: { path: '/stock', order: 20 },
  fields: [
    { id: 'id', kind: 'id', label: '编号' },
    { id: 'name', kind: 'text', label: '名称' },
  ],
} as const satisfies ResourceDef

const created: AdminApp[] = []

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await flushPromises()
}

async function open(options: AdminAppOptions, path: string, target = '#app'): Promise<AdminApp> {
  if (!document.querySelector(target)) document.body.innerHTML = '<div id="app"></div>'
  window.history.replaceState({}, '', path)
  const app = createAdminApp(options).mount(target)
  created.push(app)
  await app.router?.isReady()
  await settle()
  return app
}

const text = () => document.body.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)

afterEach(() => {
  for (const app of created.splice(0)) app.dispose()
  vi.restoreAllMocks()
})

describe('K01：空白项目只加一个模型文件与一个 provider 文件', () => {
  it('自动出现菜单、筛选、列表与新建 / 编辑表单', async () => {
    const rows = [{ code: 'S-0001', name: '杭州鲜达', contracted: true }]
    const provider: DataProvider = {
      list: vi.fn(async () => ({ rows, total: rows.length })),
      getOne: vi.fn(async (id: string) => ({ record: { ...(rows.find((r) => r.code === id) ?? {}) } })),
      create: vi.fn(async () => ({ id: 'S-0002' })),
      update: vi.fn(async () => undefined),
    }
    await open({ models: { '/model/supplier/model.ts': { default: supplier } }, providers: { '/app/api/supplier.ts': { default: provider } } }, '/')
    expect(window.location.pathname).toBe('/suppliers')
    expect(document.querySelector('a[aria-label="供应商"][aria-current="page"]')).not.toBeNull()
    expect(text()).toContain('杭州鲜达')
    expect(button('筛选')).toBeDefined()
    expect(button('新建供应商')).toBeDefined()
    button('编辑 杭州鲜达')?.click()
    await settle()
    expect(provider.getOne).toHaveBeenCalledWith('S-0001', expect.anything())
    expect(document.querySelector('.vsa-overlay [role="dialog"]')?.textContent).toContain('名称')
  })
})

describe('C04：资源页替换为自定义页', () => {
  function pages(spy: (ctx: ProviderContext) => void) {
    const Board = defineComponent({
      props: { resourceId: { type: String, required: true } },
      setup(props) {
        const page = useAdminPage<{ id: string; name: string }>()
        const low = page.useQuery(
          () => ['low'],
          async (ctx) => {
            spy(ctx)
            return page.provider.list({ page: 1, pageSize: 5, filters: [], sort: [], cursor: null }, ctx)
          },
        )
        return () => h('section', { class: 'board' }, [h('h1', `自定义：${page.resource.label}（${props.resourceId}）`), ...(low.state.value.data?.rows ?? []).map((r) => h('p', r.name))])
      },
    })
    return { '/app/pages/stock-board.vue': { default: Board } }
  }

  it('不加载默认列表、筛选、编辑与动作；自定义页通过 useAdminPage 读数据', async () => {
    const list = vi.fn(async () => ({ rows: [{ id: 'P-1', name: '燕麦' }], total: 1 }))
    const spy = vi.fn()
    const app = await open(
      {
        models: { '/model/stock/model.ts': { default: board } },
        providers: { '/app/api/stock.ts': { default: { list, create: vi.fn(), update: vi.fn(), getOne: vi.fn() } } },
        pages: pages(spy),
      },
      '/stock',
    )
    expect(text()).toContain('自定义：库存看板（stock）')
    expect(text()).toContain('燕麦')
    expect(list).toHaveBeenCalledOnce()
    expect(spy.mock.calls[0]?.[0]).toMatchObject({ workspace: null, generation: expect.any(Number) })
    expect(button('新建库存看板')).toBeUndefined()
    expect(button('筛选')).toBeUndefined()
    expect(document.querySelector('table, .vsa-list')).toBeNull()
    expect(app.diagnostics).toEqual([])
  })

  it('从默认页切到自定义页：默认页在途的查询被取消，迟到结果不出现', async () => {
    let pending: AbortSignal | null = null
    const supplierList = vi.fn((_q: ListQuery, ctx: ProviderContext) => {
      pending = ctx.signal
      return new Promise<never>(() => undefined)
    })
    const app = await open(
      {
        models: { '/model/supplier/model.ts': { default: supplier }, '/model/stock/model.ts': { default: board } },
        providers: { '/app/api/supplier.ts': { default: { list: supplierList } }, '/app/api/stock.ts': { default: { list: async () => ({ rows: [], total: 0 }) } } },
        pages: pages(() => undefined),
      },
      '/suppliers',
    )
    expect(supplierList).toHaveBeenCalledOnce()
    await app.router?.push('/stock')
    await settle()
    expect((pending as AbortSignal | null)?.aborted).toBe(true)
    expect(text()).toContain('自定义：库存看板')
    expect(document.querySelector('.vsa-list')).toBeNull()
  })

  it('page 指向不存在的页面：诊断指出文件与路径，并给出相近候选', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = await open(
      {
        models: { '/model/stock/model.ts': { default: { ...board, page: 'stock-bord' } } },
        providers: { '/app/api/stock.ts': { default: { list: async () => ({ rows: [], total: 0 }) } } },
        pages: pages(() => undefined),
      },
      '/stock',
    )
    expect(app.diagnostics).toMatchObject([{ code: 'VSA_E_PAGE_NOT_FOUND', file: 'model/stock/model.ts', path: 'page', candidates: ['stock-board'] }])
    expect(text()).toContain('你是不是想写：stock-board')
  })

  it('页面文件放错位置时给出诊断', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = await open(
      {
        models: { '/model/supplier/model.ts': { default: supplier } },
        providers: { '/app/api/supplier.ts': { default: { list: async () => ({ rows: [], total: 0 }) } } },
        pages: { '/app/pages/Board.vue': { default: {} } },
      },
      '/',
    )
    expect(app.diagnostics).toMatchObject([{ code: 'VSA_E_PAGE_FILE', file: 'app/pages/Board.vue' }])
  })
})

describe('P01：嵌入页卸载后宿主路由、主题、弹层不受影响', () => {
  it('宿主地址、监听、主题与弹层保持原样', async () => {
    document.body.innerHTML = '<nav id="host-nav">CRM</nav><div id="host-dialog" role="dialog">宿主弹层</div><main><div id="slot"></div></main>'
    document.documentElement.setAttribute('data-theme', 'crm-blue')
    document.body.setAttribute('style', 'overflow: hidden')
    const hostEvents: string[] = []
    const hostListener = () => hostEvents.push(window.location.search)
    window.addEventListener('popstate', hostListener)

    const rows = Array.from({ length: 25 }, (_, i) => ({ code: `S-${String(i + 1).padStart(4, '0')}`, name: `供应商 ${i + 1}`, contracted: true }))
    const provider: DataProvider = {
      list: async (q) => ({ rows: rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: rows.length }),
      getOne: async (id) => ({ record: { ...(rows.find((r) => r.code === id) ?? {}) } }),
      update: async () => undefined,
    }
    const app = await open(
      { models: { '/model/supplier/model.ts': { default: supplier } }, providers: { '/app/api/supplier.ts': { default: provider } }, urlKey: 'sup' },
      '/crm/customers?tab=2#notes',
      '#slot',
    )
    await app.router?.push('/suppliers')
    await settle()
    button('第 2 页')?.click()
    await settle()
    expect(new URL(window.location.href).searchParams.get('vsa.sup')).toBe('/suppliers?page=2')
    button('编辑 供应商 21')?.click()
    await settle()
    expect(document.querySelector('#slot .vsa-overlay')).not.toBeNull()

    app.dispose()
    expect(window.location.pathname).toBe('/crm/customers')
    expect(new URL(window.location.href).searchParams.get('tab')).toBe('2')
    expect(window.location.hash).toBe('#notes')
    expect(document.querySelector('.vsa-app, .vsa-overlay')).toBeNull()
    expect(document.getElementById('host-dialog')?.textContent).toBe('宿主弹层')
    expect(document.getElementById('host-nav')?.textContent).toBe('CRM')
    expect(document.documentElement.getAttribute('data-theme')).toBe('crm-blue')
    expect(document.body.getAttribute('style')).toBe('overflow: hidden')

    // 宿主自己的前进后退照常工作，框架不再响应。
    window.history.pushState({}, '', '/crm/customers?tab=3')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(hostEvents).toEqual(['?tab=3'])
    window.removeEventListener('popstate', hostListener)
  })
})
