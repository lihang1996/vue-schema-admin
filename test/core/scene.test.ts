import { describe, expect, it } from 'vitest'
import { compileModel, findCycles } from '../../core/compile'
import { formatDiagnostic } from '../../core/diagnostic'
import { buildScenes } from '../../core/scene'
import type { CompiledResource, Diagnostic, ModelEntry, ResourceDef } from '../../core/types'
import { BASE, catalog, files, stockView } from '../fixtures/catalog'

const keys = ['catalog']

function compile(entries: readonly ModelEntry[] = files()): CompiledResource {
  const result = compileModel(entries, keys)
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  const [resource] = result.model.resources
  if (!resource) throw new Error('没有资源')
  return resource
}

function errors(entries: readonly ModelEntry[]): Diagnostic[] {
  const result = compileModel(entries, keys)
  if (result.ok) throw new Error('期望编译失败')
  return [...result.diagnostics]
}

const withFields = (patch: (f: ResourceDef['fields'][number]) => object): ResourceDef => ({ ...catalog, fields: catalog.fields.map((f) => ({ ...f, ...patch(f) })) }) as ResourceDef

describe('五场景投影', () => {
  const { scenes } = compile()

  it('筛选：只含声明了 filter 的字段，控件由运算符决定，必填单独定义', () => {
    expect(scenes.filter.map((f) => [f.id, f.op, f.control, f.required])).toEqual([
      ['id', 'eq', 'text', false],
      ['name', 'contains', 'text', true],
      ['price', 'between', 'range', false],
      ['status', 'in', 'multi-select', false],
    ])
  })

  it('必填筛选不影响列表打开：表单必填与筛选必填互不传染', () => {
    expect(scenes.filter.find((f) => f.id === 'price')?.required).toBe(false)
    expect(scenes.create.fields.find((f) => f.id === 'price')?.required).toBe(true)
    expect(scenes.list.map((c) => c.id)).toContain('name')
  })

  it('列表：list: false 的字段不出现，数字类默认右对齐', () => {
    expect(scenes.list.map((c) => [c.id, c.align])).toEqual([
      ['id', 'left'],
      ['name', 'left'],
      ['price', 'right'],
      ['stock', 'right'],
      ['status', 'left'],
    ])
  })

  it('新增：主键隐藏，带默认值，可写集合不含主键', () => {
    expect(scenes.create.fields.map((f) => f.id)).toEqual(['name', 'price', 'stock', 'status'])
    expect(scenes.create.writable).toEqual(['name', 'price', 'stock', 'status'])
    expect(scenes.create.fields.find((f) => f.id === 'status')).toMatchObject({ control: 'select', default: 'active' })
    expect(scenes.create.fields.find((f) => f.id === 'name')).toMatchObject({ span: 24, required: true })
  })

  it('编辑：主键只读且不要求必填，不在可写集合中；没有默认值', () => {
    expect(scenes.edit.fields[0]).toMatchObject({ id: 'id', mode: 'readonly', required: false })
    expect(scenes.edit.writable).toEqual(['name', 'price', 'stock', 'status'])
    expect(scenes.edit.fields.every((f) => f.default === undefined)).toBe(true)
  })

  it('详情：无标题首组在前，其余按首次出现的分组', () => {
    expect(scenes.detail.map((g) => [g.label, g.fields.map((f) => f.id)])).toEqual([
      [null, ['id', 'name', 'price', 'status']],
      ['库存', ['stock']],
      ['系统', ['updatedAt']],
    ])
  })

  it('投影顺序固定：可见性先于约束，hidden 的必填字段不进入表单与可写集合', () => {
    const r = withFields((f) => (f.id === 'stock' ? { form: { required: true, create: 'hidden', edit: 'readonly' } } : {}))
    const plan = buildScenes(r)
    expect(plan.create.fields.map((f) => f.id)).not.toContain('stock')
    expect(plan.edit.fields.find((f) => f.id === 'stock')).toMatchObject({ mode: 'readonly', required: false })
    expect(plan.edit.writable).not.toContain('stock')
  })

  it('同一输入多次投影结果完全相同', () => {
    expect(buildScenes(catalog)).toEqual(buildScenes(catalog))
  })
})

describe('视图', () => {
  it('主视图在前，额外视图按 order 与 id 排序，列可局部覆盖宽度', () => {
    const r = compile()
    expect(r.views.map((v) => v.id)).toEqual(['main', 'stock-check'])
    const view = r.views[1]
    expect(view?.columns.map((c) => [c.id, c.width])).toEqual([['name', null], ['stock', 160], ['status', null]])
    expect(view?.filters.map((f) => f.id)).toEqual(['name'])
    expect(view?.actions.map((a) => a.id)).toEqual(['export'])
  })

  it('框架提供的新建与编辑：主视图都有；写了 actions 的视图只有列出的，且可以直接列 create、edit', () => {
    expect(compile().views.map((v) => [v.id, v.implicit])).toEqual([['main', ['create', 'edit']], ['stock-check', []]])
    const listed = compile([{ file: BASE, value: catalog }, { file: 'model/catalog/view/stock-check.ts', value: { ...stockView, actions: ['edit', 'export'] } }])
    expect(listed.views[1]?.implicit).toEqual(['edit'])
    expect(listed.views[1]?.actions.map((a) => a.id)).toEqual(['export'])
    const open = compile([{ file: BASE, value: catalog }, { file: 'model/catalog/view/stock-check.ts', value: { id: 'stock-check', label: '库存巡检', columns: ['name'] } }])
    expect(open.views[1]?.implicit).toEqual(['create', 'edit'])
  })

  it('C02：未知字段定位到列位置，并给出候选', () => {
    const [d] = errors([{ file: BASE, value: catalog }, { file: 'model/catalog/view/stock-check.ts', value: { ...stockView, columns: ['name', 'stcok', 'status'] } }])
    expect(d).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', file: 'model/catalog/view/stock-check.ts', path: 'columns[1]', candidates: ['stock'] })
    expect(d?.message).toContain('第 2 列')
    expect(formatDiagnostic(d as Diagnostic)).toContain('你是不是想写：stock')
  })

  it('项目移除的字段被视图引用时，说明是被哪个项目移除的', () => {
    const result = compileModel(files(), keys, { project: 'east' })
    expect(result.ok).toBe(true)
    const view = { ...stockView, columns: ['name', 'price'] }
    const bad = compileModel([...files().slice(0, 4), { file: 'model/catalog/view/stock-check.ts', value: view }], keys, { project: 'east' })
    expect(bad.ok).toBe(false)
    if (bad.ok) return
    expect(bad.diagnostics[0]?.message).toContain('已被项目 east 移除')
  })

  it('视图 id 不能用 main，筛选字段必须有筛选投影，动作必须存在', () => {
    const at = 'model/catalog/view/v.ts'
    expect(errors([{ file: BASE, value: catalog }, { file: at, value: { ...stockView, id: 'main' } }])[0]).toMatchObject({ code: 'VSA_E_INVALID_VALUE', path: 'id' })
    expect(errors([{ file: BASE, value: catalog }, { file: at, value: { ...stockView, filters: ['stock'] } }])[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', path: 'filters[0]' })
    expect(errors([{ file: BASE, value: catalog }, { file: at, value: { ...stockView, actions: ['exprot'] } }])[0]).toMatchObject({ path: 'actions[0]', candidates: ['export'] })
  })

  it('没有资源定义的目录里的视图会报错', () => {
    expect(errors([{ file: BASE, value: catalog }, { file: 'model/ghost/view/a.ts', value: stockView }])[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', file: 'model/ghost/view/a.ts' })
  })
})

describe('联动与菜单引用', () => {
  const chain = (deps: Record<string, string[]>) => withFields((f) => (deps[f.id] ? { form: { dependsOn: deps[f.id] } } : {}))

  it('C03：联动成环输出环路路径', () => {
    const [d] = errors([{ file: BASE, value: chain({ name: ['status'], status: ['stock'], stock: ['name'] }) }])
    expect(d).toMatchObject({ code: 'VSA_E_CYCLE', file: BASE })
    expect(d?.message).toBe('字段联动成环：name → status → stock → name')
    expect(d?.path).toBe('fields[1].form.dependsOn')
  })

  it('依赖自身、依赖不存在的字段', () => {
    expect(errors([{ file: BASE, value: chain({ name: ['name'] }) }])[0]).toMatchObject({ code: 'VSA_E_CYCLE', path: 'fields[1].form.dependsOn[0]' })
    expect(errors([{ file: BASE, value: chain({ name: ['stauts'] }) }])[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', candidates: ['status'] })
  })

  it('合法的单向联动进入表单计划', () => {
    const r = compile([{ file: BASE, value: chain({ stock: ['status'] }) }])
    expect(r.scenes.create.fields.find((f) => f.id === 'stock')?.dependsOn).toEqual(['status'])
  })

  it('findCycles 结果稳定：从字典序最小的节点开始，同一个环只报一次', () => {
    const graph = new Map([['c', ['a']], ['a', ['b']], ['b', ['c']], ['d', ['d']]])
    expect(findCycles(graph)).toEqual([['a', 'b', 'c'], ['d']])
  })

  it('菜单上级必须存在且不能成环', () => {
    const a = { ...catalog, menu: { ...catalog.menu, parent: 'other' } }
    const b = { ...catalog, id: 'other', menu: { path: '/other', parent: 'catalog' } }
    const result = compileModel([{ file: BASE, value: a }, { file: 'model/other/model.ts', value: b }], keys)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics.find((d) => d.code === 'VSA_E_CYCLE')?.message).toBe('菜单上级成环：catalog → other → catalog')
    expect(errors([{ file: BASE, value: { ...catalog, menu: { ...catalog.menu, parent: 'catalgo' } } }])[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_REF', path: 'menu.parent' })
  })
})

describe('结构检查（新增投影）', () => {
  it('筛选运算符按字段类型限制，并给出候选', () => {
    const [d] = errors([{ file: BASE, value: withFields((f) => (f.id === 'status' ? { filter: { op: 'contains' } } : {})) }])
    expect(d).toMatchObject({ code: 'VSA_E_INVALID_VALUE', path: 'fields[4].filter.op' })
    expect(d?.hint).toContain('eq、in')
  })

  it('规则键按字段类型限制；默认值按规则校验；非法正则在编译期报错', () => {
    expect(errors([{ file: BASE, value: withFields((f) => (f.id === 'stock' ? { rules: { maxLength: 3 } } : {})) }])[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_KEY', path: 'fields[3].rules.maxLength' })
    expect(errors([{ file: BASE, value: withFields((f) => (f.id === 'price' ? { default: -1 } : {})) }])[0]).toMatchObject({ code: 'VSA_E_INVALID_VALUE', path: 'fields[2].default' })
    expect(errors([{ file: BASE, value: withFields((f) => (f.id === 'status' ? { default: 'gone' } : {})) }])[0]?.message).toContain('不是可选的值')
    expect(errors([{ file: BASE, value: withFields((f) => (f.id === 'name' ? { rules: { pattern: '[a-' } } : {})) }])[0]).toMatchObject({ code: 'VSA_E_INVALID_VALUE', path: 'fields[1].rules' })
    expect(errors([{ file: BASE, value: withFields((f) => (f.id === 'stock' ? { rules: { min: 5, max: 1 } } : {})) }])[0]?.message).toContain('大于')
    expect(errors([{ file: BASE, value: withFields((f) => (f.id === 'updatedAt' ? { default: 'x' } : {})) }])[0]).toMatchObject({ code: 'VSA_E_UNKNOWN_KEY', path: 'fields[5].default' })
  })

  it('动作：必须声明权限键，id 唯一，scope 受限', () => {
    const bad = { ...catalog, actions: [{ id: 'a', label: 'A', scope: 'row' }, { id: 'a', label: 'B', scope: 'rows', ability: 'x' }] }
    expect(errors([{ file: BASE, value: bad }]).map((d) => `${d.code} ${d.path}`)).toEqual([
      'VSA_E_MISSING_KEY actions[0].ability',
      'VSA_E_DUPLICATE_ID actions[1].id',
      'VSA_E_INVALID_VALUE actions[1].scope',
    ])
  })

  it('一次报告全部问题，不在第一个错误处停止', () => {
    const bad = withFields((f) => (f.id === 'name' ? { list: { widht: 100 } } : f.id === 'stock' ? { form: { span: 7 } } : {}))
    expect(errors([{ file: BASE, value: bad }]).map((d) => d.path)).toEqual(['fields[1].list.widht', 'fields[3].form.span'])
  })
})
