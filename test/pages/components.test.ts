// @vitest-environment happy-dom
/**
 * 阶段 5 组件与交互：列表（D01–D05）、表单（F01–F05）、键盘与反复挂载（N12）。
 */
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAdminApp, type AdminApp, type AdminAppOptions } from '../../app/pages/index'
import { RequestError, type RequestFn } from '../../app/pages/common/request'
import type { DataProvider, ListQuery, ProviderContext, UpdateContext, WriteContext } from '../../app/pages/provider'
import type { EnumOption, ResourceDef } from '../../core/types'

const item = {
  id: 'item',
  label: '商品',
  identity: 'id',
  provider: 'item',
  menu: { path: '/items' },
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 100 } },
    { id: 'name', kind: 'text', label: '名称', form: { required: 'create' }, filter: { op: 'contains' } },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2, list: { sortable: true }, form: { group: '价格' } },
    { id: 'stock', kind: 'integer', label: '库存', default: 0 },
    { id: 'featured', kind: 'boolean', label: '推荐', filter: { op: 'eq' }, list: false },
    { id: 'tags', kind: 'enum', label: '标签', multiple: true, list: false, options: [{ value: 'new', label: '新品' }, { value: 'hot', label: '热卖' }] },
    { id: 'province', kind: 'enum', label: '省份', list: false, options: [{ value: 'zj', label: '浙江' }, { value: 'js', label: '江苏' }] },
    { id: 'city', kind: 'enum', label: '城市', source: 'provider', options: [], list: false, form: { dependsOn: ['province'] } },
  ],
  actions: [
    { id: 'remove', label: '删除', scope: 'row', ability: 'item.remove', danger: true },
    { id: 'archive', label: '归档', scope: 'batch', ability: 'item.archive' },
  ],
} as const satisfies ResourceDef

type Row = { id: string; name: string; price: number; stock: number; featured: boolean; tags: string[]; province: string | null; city: string | null }

function rows(n: number): Row[] {
  return Array.from({ length: n }, (_, i) => ({ id: `P-${1001 + i}`, name: `商品 ${i + 1}`, price: 4990, stock: 12, featured: true, tags: ['new'], province: 'zj', city: 'hz' }))
}

/** 内存里的页码协议后端。 */
function store(n: number) {
  const data = rows(n)
  const versions = new Map<string, number>(data.map((r) => [r.id, 7]))
  const list = vi.fn(async (q: ListQuery) => ({ rows: data.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: data.length }))
  const getOne = vi.fn(async (id: string) => {
    const record = data.find((r) => r.id === id)
    if (!record) throw new RequestError({ kind: 'not-found', status: 404, requestId: 'r' })
    return { record: { ...record }, version: String(versions.get(id)) }
  })
  const update = vi.fn(async (id: string, patch: Readonly<Record<string, unknown>>, ctx: UpdateContext) => {
    const current = String(versions.get(id))
    if (ctx.version !== current) throw new RequestError({ kind: 'conflict', status: 409, requestId: ctx.requestId })
    const index = data.findIndex((r) => r.id === id)
    data[index] = { ...(data[index] as Row), ...(patch as Partial<Row>) }
    versions.set(id, (versions.get(id) ?? 0) + 1)
  })
  const create = vi.fn(async (values: Readonly<Record<string, unknown>>) => {
    const id = `P-${2000 + data.length}`
    data.push({ ...(values as Row), id })
    return { id }
  })
  const remove = vi.fn(async (id: string) => {
    const index = data.findIndex((r) => r.id === id)
    if (index >= 0) data.splice(index, 1)
  })
  const city = vi.fn(async (deps: Readonly<Record<string, unknown>>): Promise<readonly EnumOption[]> => (deps['province'] === 'zj' ? [{ value: 'hz', label: '杭州' }] : [{ value: 'nj', label: '南京' }]))
  const provider: DataProvider = { list, getOne, update, create, remove, options: { city } }
  return { data, versions, list, getOne, update, create, remove, provider }
}

const created: AdminApp[] = []

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await flushPromises()
}

async function open(provider: DataProvider, path = '/items', extra: Partial<AdminAppOptions> = {}): Promise<AdminApp> {
  document.body.innerHTML = '<div id="app"></div>'
  window.history.replaceState({}, '', path)
  const app = createAdminApp({
    config: { title: '测试' },
    models: { '/model/item/model.ts': { default: item } },
    providers: { '/app/api/item.ts': { default: provider } },
    ...extra,
  }).mount('#app')
  created.push(app)
  await app.router?.isReady()
  await settle()
  return app
}

const text = () => document.body.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)

function click(label: string): void {
  const found = button(label)
  if (!found) throw new Error(`找不到按钮「${label}」；页面上有：${[...document.querySelectorAll('button')].map((b) => b.textContent?.trim() || b.getAttribute('aria-label')).join(' | ')}`)
  found.click()
}

function field(label: string): HTMLInputElement | HTMLSelectElement {
  const labelEl = [...document.querySelectorAll('.vsa-overlay label, .vsa-search label')].find((l) => l.textContent?.replace(/[*（必填）\s]/g, '') === label)
  const id = labelEl?.getAttribute('for')
  const el = id ? document.getElementById(id) : null
  if (!el) throw new Error(`找不到字段「${label}」`)
  return el as HTMLInputElement | HTMLSelectElement
}

function type(el: HTMLInputElement | HTMLSelectElement, value: string): void {
  el.value = value
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'))
}

afterEach(() => {
  for (const app of created.splice(0)) app.dispose()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('列表（T5.1）', () => {
  it('D01：页码协议与 offset/limit 协议，43 条每页 20 都显示 3 页', async () => {
    const pageStore = store(43)
    await open(pageStore.provider)
    expect(text()).toContain('共 43 条，3 页')
    expect(button('第 3 页')).toBeDefined()

    const all = rows(43)
    const offsetApi = vi.fn(async (offset: number, limit: number) => ({ items: all.slice(offset, offset + limit), count: all.length }))
    const offsetProvider: DataProvider = {
      options: pageStore.provider.options ?? {},
      async list({ page, pageSize }) {
        const body = await offsetApi((page - 1) * pageSize, pageSize)
        return { rows: body.items, total: body.count }
      },
    }
    created.splice(0).forEach((a) => a.dispose())
    await open(offsetProvider)
    expect(text()).toContain('共 43 条，3 页')
    click('第 3 页')
    await settle()
    expect(offsetApi).toHaveBeenLastCalledWith(40, 20)
    expect(text()).toContain('第 41–43 条，共 43 条')
  })

  it('D02：第 3 页只有一条，删除后回到第 2 页，只补查一次', async () => {
    const s = store(41)
    await open(s.provider, '/items?page=3')
    expect(text()).toContain('第 41–41 条')
    s.list.mockClear()
    click('删除 商品 41')
    await settle()
    expect(text()).toContain('删除「商品 41」')
    click('确认删除')
    await settle()
    expect(s.remove).toHaveBeenCalledOnce()
    expect(window.location.search).toBe('?page=2')
    expect(s.list.mock.calls.map(([q]) => q.page)).toEqual([3, 2])
    expect(text()).toContain('第 21–40 条，共 40 条')
  })

  it('D03：只有游标的接口不虚构总页数；直接打开没走过的页回到第 1 页', async () => {
    const all = rows(45)
    const list = vi.fn(async (q: ListQuery) => {
      const start = q.cursor === null ? 0 : Number(q.cursor)
      const end = start + q.pageSize
      return { rows: all.slice(start, end), total: null, next: end < all.length ? String(end) : null }
    })
    const options = store(0).provider.options ?? {}
    await open({ list, options })
    expect(text()).toContain('第 1–20 条')
    expect(text()).not.toMatch(/，\d+ 页/)
    expect(button('第 2 页')).toBeUndefined()
    click('下一页 →')
    await settle()
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, cursor: '20' }), expect.anything())
    click('下一页 →')
    await settle()
    expect(text()).toContain('第 41–45 条')
    expect(button('下一页 →')?.disabled).toBe(true)

    created.splice(0).forEach((a) => a.dispose())
    list.mockClear()
    await open({ list, options }, '/items?page=3')
    expect(window.location.search).toBe('')
    expect(list.mock.calls.every(([q]) => q.cursor === null)).toBe(true)
  })

  it('D04：接口返回 204 也给出回执（操作标识）', async () => {
    const s = store(3)
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    let operation = ''
    const provider: DataProvider = {
      ...s.provider,
      async remove(id, ctx: WriteContext) {
        operation = ctx.operation
        await ctx.request({ method: 'DELETE', url: `items/${id}` })
      },
    }
    await open(provider)
    click('删除 商品 1')
    await settle()
    click('确认删除')
    await settle()
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(operation).toMatch(/^op_/)
    expect(text()).toContain('已删除「商品 1」')
    expect(text()).toContain(`操作 ${operation}`)
  })

  it('D05：批量 10 项失败 2 项，只重试失败的 2 项', async () => {
    const s = store(10)
    let failing = new Set(['P-1003', 'P-1007'])
    const archive = vi.fn(async (id: string) => {
      if (failing.has(id)) throw new RequestError({ kind: 'server', status: 500, requestId: 'r' })
    })
    await open({ ...s.provider, actions: { archive } })
    const all = document.querySelector<HTMLInputElement>('input[aria-label="选择本页全部"]')
    all?.click()
    await settle()
    expect(text()).toContain('已选 10 项')
    click('归档')
    await settle()
    expect(archive).toHaveBeenCalledTimes(10)
    expect(text()).toContain('成功 8 项，失败 2 项')
    expect(text()).toContain('已选 2 项')
    failing = new Set()
    archive.mockClear()
    click('重试失败的 2 项')
    await settle()
    expect(archive.mock.calls.map(([id]) => id)).toEqual(['P-1003', 'P-1007'])
    expect(text()).toContain('「归档」成功 2 项')
  })

  it('排序与筛选写进地址栏；筛选「否」提交 false；条件胶囊可清除', async () => {
    const s = store(5)
    await open(s.provider)
    click('售价，未排序，点击升序排列')
    await settle()
    expect(window.location.search).toBe('?sort=price.asc')
    expect(s.list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: [{ field: 'price', dir: 'asc' }, { field: 'id', dir: 'asc' }] }), expect.anything())

    click('筛选')
    await settle()
    const no = [...document.querySelectorAll<HTMLInputElement>('.vsa-search input[type="radio"]')][2]
    no?.click()
    await settle()
    expect(s.list).toHaveBeenCalledTimes(2)
    click('查询')
    await settle()
    expect(new URLSearchParams(window.location.search).get('f.featured')).toBe('false')
    expect(s.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, filters: [{ field: 'featured', op: 'eq', value: false }] }), expect.anything())
    expect(text()).toContain('推荐 否')
    s.data.splice(0)
    click('清除筛选')
    await settle()
    expect(window.location.search).toBe('')
  })
})

describe('表单（T5.2）', () => {
  it('F01：零、false、空数组保存后含义保持；只提交改过的字段', async () => {
    const s = store(3)
    await open(s.provider)
    click('编辑 商品 1')
    await settle()
    expect(s.getOne).toHaveBeenCalledWith('P-1001', expect.anything())
    type(field('库存') as HTMLInputElement, '0')
    ;(field('推荐') as HTMLInputElement).click()
    document.querySelector<HTMLInputElement>('.vsa-overlay input[type="checkbox"][value="new"]')?.click()
    await settle()
    expect(text()).toContain('有未保存的更改')
    click('保存')
    await settle()
    expect(s.update).toHaveBeenCalledWith('P-1001', { stock: 0, featured: false, tags: [] }, expect.objectContaining({ version: '7' }))
    expect(s.data[0]).toMatchObject({ stock: 0, featured: false, tags: [] })
    expect(document.querySelector('.vsa-overlay')).toBeNull()
  })

  it('F02：名称只在新增必填，全部错误一起显示；金额超精度不截断', async () => {
    const s = store(3)
    await open(s.provider)
    click('新建商品')
    await settle()
    type(field('售价') as HTMLInputElement, '49.905')
    await settle()
    click('新建')
    await settle()
    expect(text()).toContain('有 2 处需要修改')
    expect(text()).toContain('名称必填')
    expect(text()).toContain('售价最多保留 2 位小数，不会自动截断')
    expect(text()).toContain('价格 · 1 个错误')
    expect(s.create).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe(field('名称').id)
    type(field('名称') as HTMLInputElement, '燕麦')
    await settle()
    expect(text()).not.toContain('名称必填')
    expect(text()).toContain('售价最多保留 2 位小数，不会自动截断')
    type(field('售价') as HTMLInputElement, '49.90')
    await settle()
    click('新建')
    await settle()
    expect(s.create).toHaveBeenCalledWith(expect.objectContaining({ name: '燕麦', price: 4990, stock: 0 }), expect.anything())

    click('编辑 商品 1')
    await settle()
    type(field('名称') as HTMLInputElement, '')
    await settle()
    click('保存')
    await settle()
    expect(text()).not.toContain('名称必填')
    expect(s.update).toHaveBeenCalledWith('P-1001', { name: '' }, expect.anything())
  })

  it('F03：连续切换省份，只显示最终的城市候选', async () => {
    const s = store(1)
    const pending: Record<string, (options: EnumOption[]) => void> = {}
    const city = vi.fn((deps: Readonly<Record<string, unknown>>) => new Promise<readonly EnumOption[]>((resolve) => (pending[String(deps['province'])] = resolve)))
    await open({ ...s.provider, options: { city } })
    click('编辑 商品 1')
    await settle()
    expect(city).toHaveBeenCalledWith({ province: 'zj' }, expect.anything())
    pending['zj']?.([{ value: 'hz', label: '杭州' }])
    await settle()
    type(field('省份'), 'js')
    await settle()
    expect((field('城市') as HTMLSelectElement).value).toBe('')
    type(field('省份'), 'zj')
    await settle()
    type(field('省份'), 'js')
    await settle()
    expect(text()).toContain('正在加载候选')
    pending['js']?.([{ value: 'nj', label: '南京' }])
    await settle()
    const options = () => [...(field('城市') as HTMLSelectElement).options].map((o) => o.textContent)
    expect(options()).toEqual(['请选择', '南京'])
  })

  it('F04：同一记录两个编辑会话，后者冲突，草稿保留，基于新版本保存', async () => {
    const s = store(3)
    await open(s.provider)
    click('编辑 商品 1')
    await settle()
    // 另一个会话先保存了改价。
    s.data[0] = { ...(s.data[0] as Row), price: 4590 }
    s.versions.set('P-1001', 8)
    type(field('售价') as HTMLInputElement, '59.90')
    await settle()
    click('保存')
    await settle()
    expect(text()).toContain('这条记录已被他人修改（现为版本 8）')
    expect(text()).toContain('原值 ¥49.90 → 服务端最新值 ¥45.90')
    expect((field('售价') as HTMLInputElement).value).toBe('59.90')
    click('基于版本 8 保存')
    await settle()
    expect(s.update).toHaveBeenLastCalledWith('P-1001', { price: 5990 }, expect.objectContaining({ version: '8' }))
    expect(s.data[0]?.price).toBe(5990)
  })

  it('F05：保存成功但列表刷新失败，重试只读列表', async () => {
    const s = store(3)
    await open(s.provider)
    s.list.mockImplementation(async () => {
      throw new RequestError({ kind: 'server', status: 503, requestId: 'req_list', retryable: false })
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    click('编辑 商品 1')
    await settle()
    type(field('名称') as HTMLInputElement, '燕麦片')
    await settle()
    click('保存')
    await settle()
    expect(s.update).toHaveBeenCalledOnce()
    expect(text()).toContain('已保存「商品 1」')
    expect(text()).toContain('刷新失败')
    s.list.mockImplementation(async (q: ListQuery) => ({ rows: s.data.slice(0, q.pageSize), total: s.data.length }))
    click('重试')
    await settle()
    expect(s.update).toHaveBeenCalledOnce()
    expect(text()).toContain('燕麦片')
    expect(text()).not.toContain('刷新失败')
  })

  it('有未保存的更改时关闭先确认；选择「继续编辑」草稿保留', async () => {
    const s = store(1)
    await open(s.provider)
    click('编辑 商品 1')
    await settle()
    type(field('名称') as HTMLInputElement, '改了')
    await settle()
    click('取消')
    await settle()
    expect(text()).toContain('放弃未保存的更改？')
    click('继续编辑')
    await settle()
    expect((field('名称') as HTMLInputElement).value).toBe('改了')
    click('取消')
    await settle()
    click('放弃更改')
    await settle()
    expect(document.querySelector('.vsa-overlay')).toBeNull()
  })

  it('切换工作区前先确认未保存的更改：取消则留在原工作区且草稿保留，确认后才切换', async () => {
    const s = store(5)
    const places = [
      { id: 'east', label: '华东' },
      { id: 'south', label: '华南' },
    ]
    const info = (workspace: string) => ({ user: { id: 'u1', name: '张三' }, abilities: ['*'], workspaces: places, workspace })
    const asked: string[] = []
    const app = await open(s.provider, '/items', {
      session: {
        load: async () => info('east'),
        switchWorkspace: async (id) => {
          asked.push(id)
          return info(id)
        },
      },
    })
    click('编辑 商品 1')
    await settle()
    type(field('名称') as HTMLInputElement, '改了')
    await settle()
    // 宿主代码（或页面上的切换入口）请求切换：先弹出确认，宿主的 switchWorkspace 还没被调用
    const first = app.session?.switchWorkspace('south')
    if (!first) throw new Error('没有会话')
    await settle()
    expect(text()).toContain('放弃未保存的更改？')
    expect(asked).toEqual([])
    click('继续编辑')
    await settle()
    await expect(first).resolves.toBe('canceled')
    expect(app.session?.state.workspace?.id).toBe('east')
    expect((field('名称') as HTMLInputElement).value).toBe('改了')
    // 用户确认放弃：抽屉关闭，切换完成，页面上没有残留的弹层
    const second = app.session?.switchWorkspace('south')
    if (!second) throw new Error('没有会话')
    await settle()
    click('放弃更改')
    await settle()
    await expect(second).resolves.toBe('switched')
    expect(asked).toEqual(['south'])
    expect(app.session?.state.workspace?.id).toBe('south')
    expect(document.querySelector('.vsa-overlay')).toBeNull()
  })

  it('视图页签可以用键盘切换；页签与内容区通过 aria-controls 关联', async () => {
    const s = store(5)
    const views = { '/model/item/model.ts': { default: item }, '/model/item/view/check.ts': { default: { id: 'check', label: '巡检', columns: ['name'], actions: [] } } }
    await open(s.provider, '/items', { models: views })
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    // 当前页签带总数（5 条）
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['商品 5', '巡检'])
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1])
    const panel = document.querySelector<HTMLElement>('[role="tabpanel"]')
    expect(panel?.id).toBe('vsa-panel-item')
    expect(tabs[0]?.getAttribute('aria-controls')).toBe('vsa-panel-item')
    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs[0]?.id)
    tabs[0]?.focus()
    tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await settle()
    expect(document.activeElement).toBe(tabs[1])
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true')
    expect(tabs[1]?.tabIndex).toBe(0)
    expect(window.location.search).toContain('view=check')
    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs[1]?.id)
    // 左方向键从第一个绕到最后一个，End 回到最后，Home 回到第一个
    tabs[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    await settle()
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true')
    tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    await settle()
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true')
    // 只有一个视图时没有页签，也不给内容区 tabpanel 角色
    created.splice(0).forEach((app) => app.dispose())
    await open(s.provider, '/items')
    expect(document.querySelectorAll('[role="tab"]').length).toBe(0)
    expect(document.querySelector('[role="tabpanel"]')).toBeNull()
  })

  it('写入超时：标记结果未知，不重放；核实后确认已生效', async () => {
    const s = store(1)
    const update = vi.fn(async (id: string, patch: Readonly<Record<string, unknown>>, ctx: UpdateContext) => {
      await s.update(id, patch, ctx)
      throw new RequestError({ kind: 'unknown-result', requestId: ctx.requestId, operation: ctx.operation })
    })
    await open({ ...s.provider, update })
    click('编辑 商品 1')
    await settle()
    type(field('名称') as HTMLInputElement, '核实')
    await settle()
    click('保存')
    await settle()
    expect(text()).toContain('保存的结果尚未确认，不会自动重试')
    expect(button('保存')?.disabled).toBe(true)
    click('重新核实')
    await settle()
    expect(update).toHaveBeenCalledOnce()
    expect(text()).toContain('已核实：「商品 1」的修改已生效')
  })
})

describe('可访问性与挂载（T5.5、N12）', () => {
  it('抽屉打开时焦点进入第一个可编辑项，Tab 在内部循环，Esc 关闭并回到触发按钮', async () => {
    const s = store(1)
    await open(s.provider)
    const trigger = button('编辑 商品 1')
    trigger?.focus()
    trigger?.click()
    await settle()
    const panel = document.querySelector<HTMLElement>('.vsa-overlay [role="dialog"]')
    expect(panel?.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(field('名称'))
    const buttons = panel ? [...panel.querySelectorAll<HTMLElement>('button:not([disabled])')] : []
    buttons[buttons.length - 1]?.focus()
    panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(panel?.querySelector('button'))
    panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    expect(document.querySelector('.vsa-overlay')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('N12：宿主有主题、弹层与拦截器，反复挂载 30 次后不残留节点、监听与样式', async () => {
    const s = store(3)
    document.body.innerHTML = '<div id="host-overlay" class="host-dialog">宿主弹层</div><div id="app"></div>'
    document.body.setAttribute('style', 'overflow: auto')
    document.documentElement.setAttribute('data-theme', 'host-dark')
    const hostRequest: RequestFn = <T>() => Promise.resolve({} as T)
    const add = vi.spyOn(HTMLElement.prototype, 'addEventListener')
    const remove = vi.spyOn(HTMLElement.prototype, 'removeEventListener')
    for (let i = 0; i < 30; i += 1) {
      window.history.replaceState({}, '', '/items')
      const app = createAdminApp({
        config: { title: '测试', theme: 'dark' },
        models: { '/model/item/model.ts': { default: item } },
        providers: { '/app/api/item.ts': { default: s.provider } },
        request: hostRequest,
      }).mount('#app')
      await app.router?.isReady()
      await settle()
      expect(document.querySelector('[data-vsa-theme="dark"]')).not.toBeNull()
      click('编辑 商品 1')
      await settle()
      expect(document.querySelector('#app .vsa-overlay')).not.toBeNull()
      app.dispose()
    }
    const keydown = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === 'keydown').length
    expect(keydown(add)).toBe(30)
    expect(keydown(remove)).toBe(30)
    expect(document.querySelector('.vsa-overlay, .vsa-app')).toBeNull()
    expect(document.getElementById('host-overlay')?.textContent).toBe('宿主弹层')
    expect(document.body.getAttribute('style')).toBe('overflow: auto')
    expect(document.documentElement.getAttribute('data-theme')).toBe('host-dark')
  })

  it('金额区间筛选：起点与终点的可访问名称落在输入框上，而不是外层的币种装饰', async () => {
    const s = store(5)
    const priced = { ...item, fields: item.fields.map((f) => (f.id === 'price' ? { ...f, filter: { op: 'between' } } : f)) }
    await open(s.provider, '/items', { models: { '/model/item/model.ts': { default: priced } } })
    click('筛选')
    await settle()
    const from = document.querySelector('[aria-label="售价起点"]')
    const to = document.querySelector('[aria-label="售价终点"]')
    expect(from?.tagName).toBe('INPUT')
    expect(to?.tagName).toBe('INPUT')
    expect(document.querySelectorAll('[aria-label="售价起点"]')).toHaveLength(1)
    type(from as HTMLInputElement, '1000')
    click('查询')
    await settle()
    // 金额输入 1000 按两位小数存成最小单位 100000
    expect(s.list).toHaveBeenLastCalledWith(expect.objectContaining({ filters: [{ field: 'price', op: 'between', value: { from: 100000, to: null } }] }), expect.anything())
  })

  it('自定义控件：注册后按契约接收值并只更新草稿；未注册时给出可定位的诊断', async () => {
    const s = store(1)
    const withControl = { ...item, fields: item.fields.map((f) => (f.id === 'name' ? { ...f, form: { control: 'upper-text' } } : f)) }
    document.body.innerHTML = '<div id="app"></div>'
    window.history.replaceState({}, '', '/items')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const broken = createAdminApp({ config: {}, models: { '/model/item/model.ts': { default: withControl } }, providers: { '/app/api/item.ts': { default: s.provider } } })
    created.push(broken)
    expect(broken.diagnostics[0]).toMatchObject({ code: 'VSA_E_CONTROL_NOT_FOUND', path: 'fields[1].form.control' })

    const { defineComponent, h } = await import('vue')
    const Upper = defineComponent({
      inheritAttrs: false,
      props: { id: { type: String, required: true }, value: { type: null, default: undefined } },
      emits: ['update:value', 'blur'],
      setup(props, { emit }) {
        return () => h('input', { id: props.id, class: 'upper', value: props.value, onInput: (e: Event) => emit('update:value', (e.target as HTMLInputElement).value.toUpperCase()) })
      },
    })
    const app = createAdminApp({ config: {}, models: { '/model/item/model.ts': { default: withControl } }, providers: { '/app/api/item.ts': { default: s.provider } }, controls: { 'upper-text': Upper } }).mount('#app')
    created.push(app)
    await app.router?.isReady()
    await settle()
    click('编辑 商品 1')
    await settle()
    type(document.querySelector<HTMLInputElement>('input.upper') as HTMLInputElement, 'oat')
    await settle()
    click('保存')
    await settle()
    expect(s.update).toHaveBeenCalledWith('P-1001', { name: 'OAT' }, expect.anything())
  })
})

// ProviderContext 在测试里只用于类型检查。
export type { ProviderContext }

describe('跨会话与未确认写入', () => {
  function selectAll() {
    document.querySelector<HTMLInputElement>('input[aria-label="选择本页全部"]')?.click()
  }

  it.each(['切区', '换号', '撤权', '卸载'])('%s 后停止批量出队，丢弃迟到的失败与提示', async (reason) => {
    const s = store(10)
    const workspaces = [{ id: 'east', label: '华东' }, { id: 'south', label: '华南' }]
    let userId = 'u'
    let abilities = ['*']
    const info = (workspace: string) => ({ user: { id: userId, name: '员工' }, abilities, workspaces, workspace })
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    const sent: string[] = []
    const archive = async (id: string, ctx: WriteContext) => {
      sent.push(id + ':' + ctx.workspace)
      await gate
      throw new Error('旧请求失败')
    }
    const app = await open({ ...s.provider, actions: { archive } }, '/items', {
      session: { load: async () => info('east'), switchWorkspace: async (id) => info(id) },
    })
    selectAll()
    await settle()
    click('归档')
    await settle()
    expect(sent.length).toBe(4)
    if (reason === '切区') expect(await app.session?.switchWorkspace('south')).toBe('switched')
    else if (reason === '卸载') app.dispose()
    else {
      if (reason === '撤权') abilities = []
      else userId = 'v'
      await app.session?.reload()
    }
    release()
    await settle()
    expect(sent).toEqual(['P-1001:east', 'P-1002:east', 'P-1003:east', 'P-1004:east'])
    expect(text()).not.toContain('旧请求失败')
  })

  it.each([false, true])('核实后只提交本人改动，同字段冲突需显式确认（冲突 %s）', async (overlap) => {
    const s = store(1)
    const row = s.data[0]
    if (!row) throw Error('缺少记录')
    const update = vi.fn(async (id: string, patch: Readonly<Record<string, unknown>>, ctx: UpdateContext) => {
      if (ctx.version === '7') {
        row.stock = 19
        if (overlap) row.name = '其他用户'
        s.versions.set(id, 8)
        throw new RequestError({ kind: 'unknown-result', requestId: ctx.requestId, operation: ctx.operation })
      }
      await s.update(id, patch, ctx)
    })
    await open({ ...s.provider, update })
    click('编辑 商品 1')
    await settle()
    type(field('名称'), '新名称')
    await settle()
    click('保存')
    await settle()
    click('重新核实')
    await settle()
    expect(update).toHaveBeenCalledOnce()
    expect(text()).not.toContain('修改没有生效')
    expect(text()).toContain(update.mock.calls[0]?.[2].operation ?? '缺少操作标识')
    if (overlap) expect(text()).toContain('双方都改过')
    click(overlap ? '基于版本 8 保存' : '保存')
    await settle()
    expect(update.mock.calls[1]?.[1]).toEqual({ name: '新名称' })
    expect(s.data[0]?.stock).toBe(19)
  })

  it.each([false, true])('每条未知写入保留原操作号，不参与失败重试（混合 %s）', async (mixed) => {
    const s = store(mixed ? 4 : 2)
    const calls: string[] = []
    const archive = async (id: string, ctx: WriteContext) => {
      calls.push(id + ':' + ctx.operation)
      if (id === 'P-1004') return
      if (id === 'P-1003') throw Error('明确失败')
      if (mixed && id === 'P-1001') throw new RequestError({ kind: 'timeout', requestId: ctx.requestId })
      if (mixed && id === 'P-1002') throw new TypeError('断网')
      throw new RequestError({ kind: 'unknown-result', requestId: ctx.requestId, operation: ctx.operation })
    }
    await open({ ...s.provider, actions: { archive } })
    selectAll()
    await settle()
    click('归档')
    await settle()
    const count = mixed ? 4 : 2
    expect(calls).toHaveLength(count)
    expect(button('重试失败的 2 项')).toBeUndefined()
    if (mixed) {
      click('重试失败的 1 项')
      await settle()
      expect(calls[count]).toMatch(/^P-1003:/)
    } else {
      selectAll()
      await settle()
      click('归档')
      await settle()
    }
    expect(calls).toHaveLength(count + Number(mixed))
    for (const call of calls.slice(0, 2)) expect(text()).toContain(call.slice(call.indexOf(':') + 1))
  })
})

it('换号后不把旧编辑的成功回执发送给新账号', async () => {
  const s = store(1)
  let userId = 'a'
  let release = () => {}
  const gate = new Promise<void>((resolve) => { release = resolve })
  const update = vi.fn(async () => gate)
  const app = await open({ ...s.provider, update }, '/items', {
    session: { load: async () => ({user: { id: userId, name: userId }, abilities: ['*']}) },
  })
  click('编辑 商品 1')
  await settle()
  type(field('名称'), '旧草稿')
  click('保存')
  await settle()
  expect(update).toHaveBeenCalledOnce()
  userId = 'b'
  await app.session?.reload()
  await settle()
  const reads = s.list.mock.calls.length
  release()
  await settle()
  expect(text()).not.toContain('已保存')
  expect(s.list.mock.calls.length).toBe(reads)
})
