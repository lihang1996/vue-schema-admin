import { describe, expect, it } from 'vitest'
import { compileModel } from '../../core/compile'
import type { CompiledResource, Diagnostic, ModelEntry, ProjectDef, ResourceDef } from '../../core/types'
import { BASE, catalog, files } from '../fixtures/catalog'

const keys = ['catalog']

function compile(entries: readonly ModelEntry[], project: string | null): CompiledResource {
  const result = compileModel(entries, keys, { project })
  if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code} ${d.file} ${d.path} ${d.message}`).join('\n'))
  const [resource] = result.model.resources
  if (!resource) throw new Error('没有资源')
  return resource
}

function errors(project: ProjectDef, base: ResourceDef = catalog): Diagnostic[] {
  const result = compileModel([{ file: BASE, value: base }, { file: 'model/catalog/project/x.ts', value: project }], keys, { project: 'x' })
  if (result.ok) throw new Error('期望编译失败')
  return [...result.diagnostics]
}

const columns = (r: CompiledResource) => r.scenes.list.map((c) => c.label)

describe('项目覆盖（§7.2 验收）', () => {
  it('基础列表 5 列；华东移动库存、移除售价、增加盘点；华南保留售价并增加渠道', () => {
    expect(columns(compile(files(), null))).toEqual(['编号', '名称', '售价', '库存', '状态'])
    const east = compile(files(), 'east')
    expect(columns(east)).toEqual(['编号', '名称', '库存', '状态'])
    expect(east.actions.map((a) => a.id)).toEqual(['disable', 'export', 'stocktake'])
    expect(east.project).toBe('east')
    const south = compile(files(), 'south')
    expect(columns(south)).toEqual(['编号', '名称', '售价', '库存', '状态', '渠道'])
    expect(south.actions.map((a) => a.id)).toEqual(['disable', 'export'])
  })

  it('三个项目以任意文件顺序编译，结果完全一致，基础定义不被修改', () => {
    const snapshot = JSON.stringify(catalog)
    const [a, b, c, d, e] = files()
    const orders: ModelEntry[][] = [[a, b, c, d, e], [e, d, c, b, a], [c, a, e, b, d]]
    for (const project of ['east', 'south', 'north', null]) {
      const results = orders.map((entries) => compileModel(entries, keys, { project }))
      expect(results[1]).toEqual(results[0])
      expect(results[2]).toEqual(results[0])
    }
    expect(JSON.stringify(catalog)).toBe(snapshot)
    expect(Object.isFrozen(compile(files(), 'east').scenes)).toBe(true)
  })

  it('改基础字段标题，未覆盖该标题的项目全部更新；覆盖了的项目保持（C01、K03）', () => {
    const renamed = { ...catalog, fields: catalog.fields.map((f) => (f.id === 'price' ? { ...f, label: '销售价' } : f.id === 'stock' ? { ...f, label: '在库数' } : f)) }
    expect(columns(compile(files(renamed), null))).toContain('销售价')
    expect(columns(compile(files(renamed), 'south'))).toContain('销售价')
    expect(columns(compile(files(renamed), 'north'))).toEqual(['编号', '名称', '销售价', '可售库存', '状态'])
    expect(columns(compile(files(renamed), 'east'))).toEqual(['编号', '名称', '在库数', '状态'])
  })

  it('来源记录：每个属性记到定义它的文件', () => {
    const north = compile(files(), 'north')
    expect(north.sources['stock']).toMatchObject({ id: BASE, kind: BASE, label: 'model/catalog/project/north.ts' })
    expect(north.sources['$resource']?.['label']).toBe('model/catalog/project/north.ts')
    const east = compile(files(), 'east')
    expect(east.sources['stock']?.['$position']).toBe('model/catalog/project/east.ts')
    expect(east.sources['price']).toBeUndefined()
    expect(east.sources['action:stocktake']?.['ability']).toBe('model/catalog/project/east.ts')
    expect(compile(files(), 'south').sources['channel']?.['kind']).toBe('model/catalog/project/south.ts')
  })

  it('逐属性合并：嵌套投影按层合并，null 删除属性', () => {
    const r = compile([{ file: BASE, value: catalog }, { file: 'model/catalog/project/x.ts', value: { fields: [{ id: 'name', form: { span: 12 }, filter: null }] } }], 'x')
    const name = r.fields.find((f) => f.id === 'name')
    expect(name?.form).toEqual({ required: true, span: 12 })
    expect(name && 'filter' in name).toBe(false)
    expect(r.scenes.filter.map((f) => f.id)).toEqual(['id', 'price', 'status'])
  })

  it('越权覆盖：资源 id、主键、provider、菜单路径不可改，主键不可移除', () => {
    const list = errors({ provider: 'other', menu: { path: '/x' }, remove: { fields: ['id'] } } as unknown as ProjectDef)
    expect(list.map((d) => `${d.code} ${d.path}`)).toEqual(['VSA_E_OVERRIDE_FORBIDDEN menu.path', 'VSA_E_OVERRIDE_FORBIDDEN provider'])
    expect(errors({ remove: { fields: ['id'] } })[0]).toMatchObject({ code: 'VSA_E_OVERRIDE_FORBIDDEN', path: 'remove.fields[0]' })
  })

  it('冲突：同一项目两处修改同一属性、既覆盖又移除、重复移动', () => {
    expect(errors({ fields: [{ id: 'name', label: 'A' }, { id: 'name', label: 'B' }] })[0]).toMatchObject({ code: 'VSA_E_OVERRIDE_CONFLICT', path: 'fields[1].label' })
    expect(errors({ fields: [{ id: 'price', label: 'A' }], remove: { fields: ['price'] } })[0]).toMatchObject({ code: 'VSA_E_OVERRIDE_CONFLICT', path: 'remove.fields[0]' })
    expect(errors({ move: [{ field: 'stock', after: 'id' }, { field: 'stock', before: 'status' }] })[0]).toMatchObject({ code: 'VSA_E_OVERRIDE_CONFLICT', path: 'move[1].field' })
  })

  it('残留检查：改了类型却留着旧类型的配置', () => {
    const [d] = errors({ fields: [{ id: 'price', kind: 'integer' }] })
    expect(d).toMatchObject({ code: 'VSA_E_OVERRIDE_RESIDUE', file: 'model/catalog/project/x.ts', path: 'fields[0].currency' })
    expect(d?.hint).toContain('currency: null')
    const ok = compileModel([{ file: BASE, value: catalog }, { file: 'model/catalog/project/x.ts', value: { fields: [{ id: 'price', kind: 'integer', currency: null, scale: null }] } }], keys, { project: 'x' })
    expect(ok.ok).toBe(true)
  })

  it('引用错误给出候选：移除与移动不存在的字段、移动到已移除的字段', () => {
    expect(errors({ remove: { fields: ['prcie'] } })[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', path: 'remove.fields[0]', candidates: ['price'] })
    const [moved] = errors({ remove: { fields: ['price'] }, move: [{ field: 'stock', after: 'price' }] })
    expect(moved).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', path: 'move[0].after' })
    expect(moved?.message).toContain('已被本覆盖移除')
  })

  it('新字段必须写全；补丁里的未知键给出候选', () => {
    expect(errors({ fields: [{ id: 'channel', label: '渠道' }] })[0]).toMatchObject({ code: 'VSA_E_MISSING_KEY', path: 'fields[0].kind' })
    expect(errors({ fields: [{ id: 'name', lable: 'x' }] })[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_KEY', path: 'fields[0].lable', candidates: ['label'] })
  })

  it('选用不存在的项目时报错并给出候选', () => {
    const result = compileModel(files(), keys, { project: 'esat' })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0]).toMatchObject({ code: 'VSA_E_PROJECT_NOT_FOUND', path: 'project', candidates: ['east'] })
  })

  it('未选用的项目也做结构校验', () => {
    const result = compileModel([...files(), { file: 'model/catalog/project/bad.ts', value: { identity: 'name' } }], keys, { project: null })
    expect(result.ok).toBe(false)
  })
})
