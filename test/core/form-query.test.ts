import { describe, expect, it } from 'vitest'
import { compileModel } from '../../core/compile'
import {
  buildCreate,
  buildPatch,
  conflictRows,
  dependentsOf,
  initDraft,
  invalidInput,
  rebaseDraft,
  setField,
  validateDraft,
} from '../../core/form'
import { decodeFilters, decodeSort, encodeFilters, stableSort, toConditions, validateFilters } from '../../core/query'
import { isoToLocal, localToIso, nextDay, startOfDay } from '../../core/time'
import type { CompiledResource, ResourceDef } from '../../core/types'

const order = {
  id: 'order',
  label: '订单',
  identity: 'id',
  provider: 'order',
  menu: { path: '/orders' },
  fields: [
    { id: 'id', kind: 'id', label: '编号', filter: { op: 'in' } },
    { id: 'name', kind: 'text', label: '名称', form: { required: 'create' }, filter: { op: 'contains' } },
    { id: 'phone', kind: 'text', label: '手机号', filter: { op: 'eq', sensitive: true } },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2, filter: { op: 'between' }, list: { sortable: true } },
    { id: 'stock', kind: 'integer', label: '库存', default: 0 },
    { id: 'featured', kind: 'boolean', label: '推荐', filter: { op: 'eq' } },
    { id: 'tags', kind: 'enum', label: '标签', multiple: true, options: [{ value: 'new', label: '新品' }, { value: 'hot', label: '热卖' }], filter: { op: 'in' } },
    { id: 'province', kind: 'enum', label: '省份', options: [{ value: 'zj', label: '浙江' }, { value: 'js', label: '江苏' }] },
    { id: 'city', kind: 'enum', label: '城市', source: 'provider', options: [], form: { dependsOn: ['province'] } },
    { id: 'district', kind: 'text', label: '区县', form: { dependsOn: ['city'] } },
    { id: 'createdAt', kind: 'datetime', label: '创建时间', filter: { op: 'between' }, form: false, list: { sortable: true } },
  ],
} as const satisfies ResourceDef

function compiled(): CompiledResource {
  const result = compileModel([{ file: 'model/order/model.ts', value: order }], ['order'])
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics))
  const resource = result.model.resources[0]
  if (!resource) throw new Error('no resource')
  return resource
}

describe('业务时区', () => {
  it('全天范围转左闭右开，跨月也正确', () => {
    expect(startOfDay('2026-12-14', 'Asia/Shanghai')).toBe('2026-12-14T00:00:00+08:00')
    expect(nextDay('2026-12-31', 'Asia/Shanghai')).toBe('2027-01-01T00:00:00+08:00')
    expect(startOfDay('2026-07-01', 'America/New_York')).toBe('2026-07-01T00:00:00-04:00')
    expect(startOfDay('2026-13-01', 'Asia/Shanghai')).toBeNull()
  })

  it('输入框本地时间与带偏移的时间点互转', () => {
    expect(localToIso('2026-12-15T09:42', 'Asia/Shanghai')).toBe('2026-12-15T09:42:00+08:00')
    expect(isoToLocal('2026-12-15T01:42:00Z', 'Asia/Shanghai')).toBe('2026-12-15T09:42')
  })
})

describe('表单草稿（F01、F02）', () => {
  it('F01：零、false、空文本、空数组原样提交，未修改的字段省略', () => {
    const plan = compiled().scenes.edit
    const base = { id: 'O-1', name: '燕麦', stock: 5, featured: true, tags: ['new'], province: 'zj', city: null, district: '西湖区', price: 4990 }
    const draft = { ...initDraft(plan, base), stock: 0, featured: false, tags: [], district: '' }
    expect(buildPatch(plan, base, draft)).toEqual({ stock: 0, featured: false, tags: [], district: '' })
    expect(buildPatch(plan, base, initDraft(plan, base))).toEqual({})
    const create = compiled().scenes.create
    const fresh = { ...initDraft(create), name: '新品', stock: 0, featured: false, tags: [] }
    expect(buildCreate(create, fresh)).toEqual({ name: '新品', stock: 0, featured: false, tags: [] })
  })

  it('F02：名称只在新增必填；全部字段一起校验，不因第一个错误停止', () => {
    const resource = compiled()
    const createErrors = validateDraft(resource.scenes.create, { ...initDraft(resource.scenes.create), price: invalidInput('49.905', '售价最多保留 2 位小数，不会自动截断'), stock: 1.5 })
    expect(Object.keys(createErrors).sort()).toEqual(['name', 'price', 'stock'])
    expect(createErrors['price']?.message).toBe('售价最多保留 2 位小数，不会自动截断')
    expect(validateDraft(resource.scenes.edit, { name: '' })).toEqual({})
    expect(resource.scenes.filter.find((f) => f.id === 'name')?.required).toBe(false)
  })

  it('联动：省份改变清空城市与区县；远程候选按传入的选项校验', () => {
    const plan = compiled().scenes.create
    expect(dependentsOf(plan, 'province')).toEqual(['city', 'district'])
    const { draft, cleared } = setField(plan, { province: 'zj', city: 'hz', district: '西湖区' }, 'province', 'js')
    expect(draft).toMatchObject({ province: 'js', city: null, district: null })
    expect(cleared).toEqual(['city', 'district'])
    expect(validateDraft(plan, { name: 'x', city: 'hz' }, { city: [{ value: 'nj', label: '南京' }] })['city']?.code).toBe('oneOf')
    expect(validateDraft(plan, { name: 'x', city: 'hz' })['city']).toBeUndefined()
  })

  it('F04：冲突只列出双方都改过的字段；重建后保留我的修改，其余取最新值', () => {
    const plan = compiled().scenes.edit
    const base = { name: '燕麦', price: 4990, stock: 12 }
    const draft = { ...base, price: 5990, name: '燕麦片' }
    const latest = { name: '燕麦', price: 4590, stock: 9 }
    expect(conflictRows(plan, base, draft, latest)).toEqual([{ id: 'price', label: '售价', original: 4990, latest: 4590, mine: 5990 }])
    const rebased = rebaseDraft(plan, base, draft, latest)
    expect(rebased).toMatchObject({ name: '燕麦片', price: 5990, stock: 9 })
    expect(buildPatch(plan, latest, rebased)).toEqual({ name: '燕麦片', price: 5990 })
  })
})

describe('筛选与排序参数', () => {
  it('编码与解码往返；敏感条件不进地址栏；非法取值丢弃', () => {
    const items = compiled().scenes.filter
    const values = { id: ['00123', 'P-1'], name: '燕麦', phone: '13800000000', price: { from: 1000, to: null }, featured: false, tags: ['hot'] }
    const query = encodeFilters(items, values)
    expect(query).toEqual({ 'f.id': ['00123', 'P-1'], 'f.name': '燕麦', 'f.price': '1000~', 'f.featured': 'false', 'f.tags': ['hot'] })
    expect(decodeFilters(items, query)).toEqual({ id: ['00123', 'P-1'], name: '燕麦', price: { from: 1000, to: null }, featured: false, tags: ['hot'] })
    expect(decodeFilters(items, { 'f.price': 'abc~', 'f.tags': ['gone'], 'f.featured': 'maybe', 'f.unknown': 'x' })).toEqual({})
  })

  it('筛选「否」提交 false；时间按业务时区转左闭右开', () => {
    const items = compiled().scenes.filter
    expect(toConditions(items, { featured: false, createdAt: { from: '2026-12-14', to: '2026-12-14' } }, 'Asia/Shanghai')).toEqual([
      { field: 'featured', op: 'eq', value: false },
      { field: 'createdAt', op: 'between', value: { from: '2026-12-14T00:00:00+08:00', to: '2026-12-15T00:00:00+08:00' } },
    ])
  })

  it('筛选校验：区间顺序与解析错误一起报告', () => {
    const items = compiled().scenes.filter
    const errors = validateFilters(items, { price: { from: 5000, to: 1000 }, name: invalidInput('x', '名称无效') })
    expect(Object.keys(errors).sort()).toEqual(['name', 'price'])
  })

  it('排序只接受可排序列，末尾补主键', () => {
    const resource = compiled()
    expect(decodeSort(resource.scenes.list, 'price.desc,name.asc,price.asc,stock.bad')).toEqual([{ field: 'price', dir: 'desc' }])
    expect(stableSort([{ field: 'price', dir: 'desc' }], 'id')).toEqual([
      { field: 'price', dir: 'desc' },
      { field: 'id', dir: 'asc' },
    ])
  })
})
