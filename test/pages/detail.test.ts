// @vitest-environment happy-dom
/* eslint-disable vue/one-component-per-file -- 测试里并排定义动作面板与侧列面板 */
/**
 * 阶段 7 详情页与动作面板：列表进详情、主键不透明、换号不闪现（A02）、面板动作、侧列、接线诊断。
 */
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { createAdminApp, PanelFooter, RequestError, usePanel, type AdminApp, type AdminAppOptions } from '../../app/pages/index'
import type { SessionInfo } from '../../app/pages/common/auth'
import type { DataProvider } from '../../app/pages/provider'
import type { ResourceDef } from '../../core/types'

const customer = {
  id: 'customer',
  label: '客户',
  identity: 'code',
  provider: 'customer',
  menu: { path: '/customers' },
  aside: 'history',
  actions: [{ id: 'adjust', label: '调整额度', scope: 'row', ability: 'customer.adjust', panel: 'credit' }],
  fields: [
    { id: 'code', kind: 'id', label: '编号' },
    { id: 'name', kind: 'text', label: '名称', form: { required: true } },
    { id: 'credit', kind: 'integer', label: '额度' },
    { id: 'phone', kind: 'text', label: '电话', detail: { group: '联系方式' } },
  ],
} as const satisfies ResourceDef

type Row = { code: string; name: string; credit: number; phone: string }
const rows: Row[] = [
  { code: '00123', name: '前导零客户', credit: 100, phone: '138****0001' },
  { code: '123', name: '无前导零客户', credit: 200, phone: '138****0002' },
]

function user(id: string, name: string): SessionInfo {
  return { user: { id, name }, abilities: ['customer.adjust'] }
}

const created: AdminApp[] = []
const getOneSpy: { current: ((id: string, ctx: unknown) => Promise<{ record: Row; version: string }>) | null } = { current: null }
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await flushPromises()
}
async function open(options: Partial<AdminAppOptions>, path: string): Promise<AdminApp> {
  document.body.innerHTML = '<div id="app"></div>'
  window.history.replaceState({}, '', path)
  const provider: DataProvider<Row> = {
    list: async () => ({ rows, total: rows.length }),
    getOne: vi.fn(async (id: string, ctx) => {
      if (getOneSpy.current) return getOneSpy.current(id, ctx)
      const found = rows.find((r) => r.code === id)
      if (!found) throw new RequestError({ kind: 'not-found', status: 404, requestId: 'r1' })
      return { record: { ...found }, version: '7' }
    }),
    update: async () => undefined,
  }
  const app = createAdminApp({
    models: { '/model/customer/model.ts': { default: customer } },
    providers: { '/app/api/customer.ts': { default: provider } },
    panels: { credit: CreditPanel, history: HistoryAside },
    session: { load: async () => user('u1', '张三') },
    ...options,
  }).mount('#app')
  created.push(app)
  await app.router?.isReady()
  await settle()
  return app
}

const text = () => document.body.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === label)

/** 面板：显示当前额度与版本，提交后 done。 */
const submitted = vi.fn()
const CreditPanel = defineComponent({
  setup() {
    const panel = usePanel<Row>()
    const delta = ref(50)
    async function submit(): Promise<void> {
      const ctx = panel.writeContext()
      panel.setBusy(true)
      submitted({ id: panel.recordId, version: panel.version.value, delta: delta.value, operation: ctx.operation })
      await Promise.resolve()
      panel.done({ message: `额度已调整为 ${String((panel.record.value?.credit ?? 0) + delta.value)}`, operation: ctx.operation })
    }
    return () =>
      h('div', [
        h('p', { class: 'preview' }, `当前 ${String(panel.record.value?.credit)}，调整后 ${String((panel.record.value?.credit ?? 0) + delta.value)}`),
        h(PanelFooter, () => [h('button', { type: 'button', onClick: () => panel.close() }, '取消'), h('button', { type: 'button', onClick: submit }, '确认调整')]),
      ])
  },
})
const HistoryAside = defineComponent({
  setup() {
    const panel = usePanel<Row>()
    return () => h('p', { class: 'history' }, `历史：${panel.record.value?.name ?? ''}`)
  },
})

afterEach(() => {
  for (const app of created.splice(0)) app.dispose()
  vi.restoreAllMocks()
  submitted.mockReset()
  getOneSpy.current = null
})

describe('详情页', () => {
  it('列表点名称进入详情：分组、关键数值、版本、侧列；返回回到列表', async () => {
    const app = await open({}, '/customers')
    const link = [...document.querySelectorAll<HTMLButtonElement>('.vsa-table__open')].find((b) => b.textContent === '前导零客户')
    link?.click()
    await settle()
    expect(window.location.pathname).toBe('/customers/00123')
    expect(document.querySelector('h1')?.textContent).toBe('前导零客户')
    expect(text()).toContain('00123 · 版本 7')
    expect(document.querySelector('.vsa-detail__stat-value')?.textContent).toBe('100')
    expect(document.querySelector('[aria-label="联系方式"]')?.textContent).toContain('138****0001')
    expect(document.querySelector('.history')?.textContent).toBe('历史：前导零客户')
    ;(document.querySelector('.vsa-detail__back') as HTMLAnchorElement).click()
    await settle()
    expect(app.router?.currentRoute.value.path).toBe('/customers')
  })

  it('主键是不透明字符串：00123 与 123 是两条记录', async () => {
    await open({}, '/customers/123')
    expect(document.querySelector('h1')?.textContent).toBe('无前导零客户')
    await created[0]?.router?.push('/customers/00123')
    await settle()
    expect(document.querySelector('h1')?.textContent).toBe('前导零客户')
  })

  it('记录不存在时说明原因并给出返回列表', async () => {
    await open({}, '/customers/999')
    expect(text()).toContain('客户 999 不存在或已被删除')
    expect([...document.querySelectorAll('a')].some((a) => a.textContent === '返回客户列表')).toBe(true)
  })

  it('A02：换账号后同一编号从空状态开始，不闪现上一个账号的内容', async () => {
    let who = user('u1', '张三')
    let gate: Promise<void> = Promise.resolve()
    const provider: DataProvider<Row> = {
      list: async () => ({ rows, total: rows.length }),
      getOne: async (id) => {
        const owner = who.user.name
        await gate
        return { record: { code: id, name: `${owner}的客户`, credit: 1, phone: '' }, version: '1' }
      },
    }
    const app = await open({ session: { load: async () => who }, providers: { '/app/api/customer.ts': { default: provider } } }, '/customers/00123')
    expect(document.querySelector('h1')?.textContent).toBe('张三的客户')
    let release: () => void = () => undefined
    gate = new Promise<void>((r) => (release = r))
    who = user('u2', '李四')
    await app.session?.reload()
    await settle()
    expect(text()).not.toContain('张三的客户')
    expect(document.querySelector('h1')?.textContent).toBe('00123')
    release()
    await settle()
    expect(document.querySelector('h1')?.textContent).toBe('李四的客户')
  })
})

describe('视图', () => {
  it('provider.list 收到视图 id，多个视图共用一个 provider 时由它映射默认条件', async () => {
    const list = vi.fn(async () => ({ rows: [], total: 0 }))
    await open(
      {
        models: { '/model/customer/model.ts': { default: customer }, '/model/customer/view/low.ts': { default: { id: 'low', label: '低额度', columns: ['name', 'credit'] } } },
        providers: { '/app/api/customer.ts': { default: { list, getOne: async () => ({ record: {} }) } } },
      },
      '/customers?view=low',
    )
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'low', page: 1 }), expect.anything())
  })
})

describe('框架提供的新建与编辑', () => {
  it('声明了 create 就以声明为准：没有它的能力时不出现，也不会被自动补回', async () => {
    const declared = { ...customer, actions: [...customer.actions, { id: 'create', label: '新建客户', scope: 'page', ability: 'customer.create' }] }
    const provider = { list: async () => ({ rows, total: rows.length }), getOne: async () => ({ record: rows[0] }), create: async () => undefined, update: async () => undefined }
    await open({ models: { '/model/customer/model.ts': { default: declared } }, providers: { '/app/api/customer.ts': { default: provider } } }, '/customers')
    expect(button('新建客户')).toBeUndefined()
    expect(button('新建')).toBeUndefined()
  })

  it('视图写了 actions 时只出现列出的动作：库存巡检式视图没有编辑', async () => {
    const provider = { list: async () => ({ rows, total: rows.length }), getOne: async () => ({ record: rows[0] }), update: async () => undefined }
    const views = (actions: string[]) => ({ '/model/customer/model.ts': { default: customer }, '/model/customer/view/check.ts': { default: { id: 'check', label: '巡检', columns: ['name'], actions } } })
    await open({ models: views(['adjust']), providers: { '/app/api/customer.ts': { default: provider } } }, '/customers?view=check')
    expect(document.querySelector('.vsa-row-action')?.textContent?.trim()).toBe('调整额度')
    expect([...document.querySelectorAll('.vsa-row-action')].some((b) => b.textContent?.trim() === '编辑')).toBe(false)
    created.splice(0).forEach((app) => app.dispose())
    await open({ models: views(['edit', 'adjust']), providers: { '/app/api/customer.ts': { default: provider } } }, '/customers?view=check')
    // Element Plus 的固定列会渲染两份，按文字去重。
    expect([...new Set([...document.querySelectorAll('.vsa-row-action')].map((b) => b.textContent?.trim()))]).toEqual(['编辑', '调整额度'])
  })

  it('详情页的主操作沿用模型声明的 edit 文案，不写死「编辑」', async () => {
    const declared = { ...customer, actions: [{ id: 'edit', label: '申请转移', scope: 'row', ability: 'customer.transfer' }, ...customer.actions] }
    const provider = { list: async () => ({ rows, total: rows.length }), getOne: async () => ({ record: rows[0] }), update: async () => undefined }
    const session = { load: async () => ({ user: { id: 'u1', name: '张三' }, abilities: ['customer.transfer', 'customer.adjust'] }) }
    await open({ models: { '/model/customer/model.ts': { default: declared } }, providers: { '/app/api/customer.ts': { default: provider } }, session }, '/customers/00123')
    expect(button('编辑')).toBeUndefined()
    expect(button('申请转移')).toBeDefined()
  })
})

describe('动作面板', () => {
  it('详情页打开面板：拿到最新记录与版本，提交后关闭、提示操作标识、详情重新读取', async () => {
    const app = await open({}, '/customers/00123')
    button('调整额度')?.click()
    await settle()
    const dialog = document.querySelector('.vsa-overlay [role="dialog"]')
    expect(dialog?.textContent).toContain('调整额度')
    expect(dialog?.textContent).toContain('00123 · 版本 7')
    expect(dialog?.querySelector('.preview')?.textContent).toBe('当前 100，调整后 150')
    expect(dialog?.querySelector('.vsa-overlay__foot')?.textContent).toContain('确认调整')
    const getOne = vi.fn(async (id: string) => ({ record: { ...(rows.find((r) => r.code === id) as Row) }, version: '7' }))
    getOneSpy.current = getOne
    button('确认调整')?.click()
    await settle()
    expect(submitted).toHaveBeenCalledWith(expect.objectContaining({ id: '00123', version: '7', delta: 50, operation: expect.stringMatching(/^op_/) }))
    expect(document.querySelector('.vsa-overlay')).toBeNull()
    expect(text()).toContain('额度已调整为 150')
    expect(getOne).toHaveBeenCalledWith('00123', expect.anything())
    void app
  })

  it('提供器的 getOne 返回的形状不对时，面板报告错误而不是显示成空记录', async () => {
    await open({}, '/customers/00123')
    // 详情读出来之后，再让提供器返回坏数据；面板每次都向服务端确认最新版本。
    getOneSpy.current = async () => ({ record: null as unknown as Row, version: '1' })
    button('调整额度')?.click()
    await settle()
    const dialog = document.querySelector('.vsa-overlay [role="dialog"]')
    expect(dialog?.textContent).toContain('没能读取这条记录')
    expect(dialog?.textContent).toContain('getOne 必须返回 { record, version? }')
  })

  it('没有面板动作的能力时不出现按钮', async () => {
    await open({ session: { load: async () => ({ user: { id: 'u3', name: '外包' }, abilities: [] }) } }, '/customers/00123')
    expect(button('调整额度')).toBeUndefined()
    expect(button('编辑')).toBeDefined()
  })

  it('面板没有注册：诊断指出动作与侧列的位置', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = await open({ panels: { credt: CreditPanel } }, '/customers')
    expect(app.diagnostics.map((d) => `${d.code} ${d.path}`)).toEqual(['VSA_E_PANEL_NOT_FOUND aside', 'VSA_E_PANEL_NOT_FOUND actions[0].panel'])
    expect(app.diagnostics[1]?.candidates).toEqual(['credt'])
  })
})

it('标题和抽屉不得使用未授权的首个文本字段', async () => {
  const fields = customer.fields.map((field) => field.id === 'name' ? { ...field, ability: { read: 'view.name' } } : field)
  await open({ models: { '/model/customer/model.ts': { default: { ...customer, fields } } } }, '/customers/00123')
  expect(document.querySelector('.vsa-detail__title')?.textContent).toBe('00123')
  expect(text()).not.toContain('前导零客户')
  button('编辑')?.click()
  await settle()
  expect(document.querySelector('.vsa-overlay')).not.toBeNull()
  expect(document.querySelector('.vsa-overlay')?.textContent).not.toContain('前导零客户')
})

it('动作面板和列表的可访问名称不透传未授权值', async () => {
  const fields = customer.fields.map((field) => field.id === 'name' ? { ...field, ability: { read: 'view.name' } } : field)
  const Probe = defineComponent({
    setup() {
      const panel = usePanel<Row>()
      return () => h('p', { class: 'probe' }, JSON.stringify(panel.record.value))
    },
  })
  await open({ models: { '/model/customer/model.ts': { default: { ...customer, fields } } }, panels: { credit: Probe, history: HistoryAside } }, '/customers')
  expect(document.body.innerHTML).not.toContain('前导零客户')
  button('调整额度')?.click()
  await settle()
  const probe = document.querySelector('.probe')?.textContent
  expect(probe).toContain('00123')
  expect(probe).not.toContain('前导零客户')
})
