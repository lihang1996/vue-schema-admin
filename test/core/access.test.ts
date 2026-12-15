import { describe, expect, it } from 'vitest'
import { applyAccess, canFrom, pickWritable } from '../../core/access'
import { compileModel } from '../../core/compile'
import type { CompiledResource, ResourceDef } from '../../core/types'
import { BASE, catalog, stockView } from '../fixtures/catalog'

const guarded: ResourceDef = {
  ...catalog,
  menu: { ...catalog.menu, ability: 'catalog.view' },
  fields: catalog.fields.map((f) =>
    f.id === 'price' ? { ...f, ability: { write: 'catalog.price.write' } } : f.id === 'stock' ? { ...f, ability: { read: 'catalog.stock.read' } } : f,
  ),
}

function compile(def: ResourceDef = guarded): CompiledResource {
  const result = compileModel([{ file: BASE, value: def }, { file: 'model/catalog/view/stock-check.ts', value: stockView }], ['catalog'])
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics))
  const [resource] = result.model.resources
  if (!resource) throw new Error('没有资源')
  return resource
}

const all = canFrom(['catalog.view', 'catalog.price.write', 'catalog.stock.read', 'catalog.disable', 'catalog.export'])

describe('权限裁剪', () => {
  it('缺少查看能力：资源不可见，并说明所需能力', () => {
    const plan = applyAccess(compile(), canFrom([]))
    expect(plan).toMatchObject({ visible: false, required: 'catalog.view' })
    expect(applyAccess(compile(catalog), canFrom([])).visible).toBe(true)
  })

  it('不可读字段从筛选、列表、表单、详情与视图中一并移除', () => {
    const plan = applyAccess(compile(), canFrom(['catalog.view']))
    expect(plan.hidden).toEqual(['stock'])
    expect(plan.list.map((c) => c.id)).not.toContain('stock')
    expect(plan.edit.fields.map((f) => f.id)).not.toContain('stock')
    expect(plan.detail.map((g) => g.label)).toEqual([null, '系统'])
    expect(plan.views[1]?.columns.map((c) => c.id)).toEqual(['name', 'status'])
  })

  it('可读不可写：编辑中只读并写明所需能力，新增中不出现，可写集合不含它', () => {
    const plan = applyAccess(compile(), canFrom(['catalog.view', 'catalog.stock.read']))
    expect(plan.edit.fields.find((f) => f.id === 'price')).toMatchObject({ mode: 'readonly', required: false, lock: 'catalog.price.write' })
    expect(plan.edit.writable).not.toContain('price')
    expect(plan.create.fields.map((f) => f.id)).not.toContain('price')
    expect(plan.list.map((c) => c.id)).toContain('price')
  })

  it('动作按能力过滤，视图里的动作同步过滤', () => {
    const plan = applyAccess(compile(), canFrom(['catalog.view', 'catalog.disable']))
    expect(plan.actions.map((a) => a.id)).toEqual(['disable'])
    expect(plan.views[1]?.actions).toEqual([])
  })

  it('A03：失去改价权限后，旧草稿里的售价不会被提交', () => {
    const resource = compile()
    const draft = { name: '燕麦片', price: 5990, stock: 3 }
    expect(pickWritable(applyAccess(resource, all).edit, draft)).toEqual({ values: draft, dropped: [] })
    const after = applyAccess(resource, canFrom(['catalog.view', 'catalog.stock.read']))
    expect(pickWritable(after.edit, draft)).toEqual({ values: { name: '燕麦片', stock: 3 }, dropped: ['price'] })
  })

  it("'*' 表示全部能力", () => {
    expect(applyAccess(compile(), canFrom(['*'])).hidden).toEqual([])
  })

  it('能力键格式在编译期检查', () => {
    const bad = { ...catalog, fields: catalog.fields.map((f) => (f.id === 'price' ? { ...f, ability: { write: '改价' } } : f)) }
    const result = compileModel([{ file: BASE, value: bad }], ['catalog'])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0]).toMatchObject({ code: 'VSA_E_INVALID_VALUE', path: 'fields[2].ability.write' })
  })
})
