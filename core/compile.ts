/**
 * 编译（technical-design §6.4）：读取定义 → 检查结构与引用 → 建立索引（先登记后解析，结果与文件顺序无关）
 * → 生成静态计划（五场景有序字段、控件键、默认值、可用动作、视图）。
 */
import { createDiagnostic } from './diagnostic'
import { applyProject, baseMerge, type MergeResult } from './project'
import { checkValue, compilePattern } from './rules'
import { buildScenes, compileAction, filterItem, listColumn } from './scene'
import type {
  CompileOptions,
  CompileResult,
  CompiledResource,
  CompiledView,
  Diagnostic,
  ImplicitAction,
  ModelEntry,
  ProjectDef,
  ResourceDef,
  ViewDef,
} from './types'
import { Checker, checkProject, checkResource, checkView, isObject, join } from './validate'

const RESOURCE_FILE = /^model\/([a-z][a-z0-9-]*)\/model\.ts$/
const VIEW_FILE = /^model\/([a-z][a-z0-9-]*)\/view\/([a-z][a-z0-9-]*)\.ts$/
const PROJECT_FILE = /^model\/([a-z][a-z0-9-]*)\/project\/([a-z][a-z0-9-]*)\.ts$/

interface Group {
  resource?: { file: string; def: ResourceDef }
  views: { file: string; def: ViewDef }[]
  projects: Map<string, { file: string; def: ProjectDef }>
}

/** 模型文件的三种位置约定。不符合时返回 null。 */
export function classifyModelFile(file: string): { kind: 'resource' | 'view' | 'project'; dir: string; name: string } | null {
  const r = RESOURCE_FILE.exec(file)
  if (r?.[1]) return { kind: 'resource', dir: r[1], name: r[1] }
  const v = VIEW_FILE.exec(file)
  if (v?.[1] && v[2]) return { kind: 'view', dir: v[1], name: v[2] }
  const p = PROJECT_FILE.exec(file)
  if (p?.[1] && p[2]) return { kind: 'project', dir: p[1], name: p[2] }
  return null
}

/** 资源内部的引用与语义检查：主键、provider、联动、默认值、规则。 */
function checkReferences(merge: MergeResult, baseFile: string, providerKeys: readonly string[], out: Diagnostic[], pageKeys?: readonly string[]): void {
  const { resource, locate } = merge
  const ids = resource.fields.map((f) => f.id)
  const byId = new Map(resource.fields.map((f) => [f.id, f]))
  const report = (at: { file: string; path: string }, d: Omit<Diagnostic, 'file' | 'path' | 'candidates'>, near?: { value: string; options: readonly string[] }) =>
    out.push(createDiagnostic({ ...d, file: at.file, path: at.path, ...(near ? { near } : {}) }))

  const identity = byId.get(resource.identity)
  if (!identity) {
    report({ file: baseFile, path: 'identity' }, { code: 'VSA_E_IDENTITY', message: `identity 指向不存在的字段 "${resource.identity}"`, hint: 'identity 必须是 fields 中某个字段的 id' }, { value: resource.identity, options: ids })
  } else if (identity.kind !== 'id') {
    report({ file: baseFile, path: 'identity' }, { code: 'VSA_E_IDENTITY', message: `主键字段 "${identity.id}" 的 kind 是 ${identity.kind}`, hint: `把字段 ${identity.id} 的 kind 改成 'id'，主键一律按不透明字符串处理` })
  }

  if (!providerKeys.includes(resource.provider)) {
    report({ file: baseFile, path: 'provider' }, { code: 'VSA_E_PROVIDER_NOT_FOUND', message: `找不到数据提供器 "${resource.provider}"`, hint: `新建 app/api/${resource.provider}.ts，并默认导出包含 list 方法的对象` }, { value: resource.provider, options: providerKeys })
  }

  if (pageKeys && resource.page !== undefined && !pageKeys.includes(resource.page)) {
    report({ file: baseFile, path: 'page' }, { code: 'VSA_E_PAGE_NOT_FOUND', message: `找不到自定义页面 "${resource.page}"`, hint: `新建 app/pages/${resource.page}.vue，并在 createAdminApp 的 pages 中收集它` }, { value: resource.page, options: pageKeys })
  }

  // 字段语义：默认值、规则区间、正则
  for (const field of resource.fields) {
    if ('default' in field && field.default !== undefined) {
      const error = checkValue(field, field.default, { required: false })
      if (error) report(locate(field.id, 'default'), { code: 'VSA_E_INVALID_VALUE', message: `默认值不合法：${error.message}`, hint: '改成符合字段类型与规则的值，或删除 default' })
    }
    const rules = field.rules
    if (rules) {
      if (rules.min !== undefined && rules.max !== undefined && rules.min > rules.max) {
        report(locate(field.id, 'rules'), { code: 'VSA_E_INVALID_VALUE', message: `rules.min（${rules.min}）大于 rules.max（${rules.max}）`, hint: '交换两者或改正其中一个' })
      }
      if (rules.minLength !== undefined && rules.maxLength !== undefined && rules.minLength > rules.maxLength) {
        report(locate(field.id, 'rules'), { code: 'VSA_E_INVALID_VALUE', message: `rules.minLength（${rules.minLength}）大于 rules.maxLength（${rules.maxLength}）`, hint: '交换两者或改正其中一个' })
      }
      if (rules.pattern !== undefined && compilePattern(rules.pattern) === null) {
        report(locate(field.id, 'rules'), { code: 'VSA_E_INVALID_VALUE', message: `rules.pattern 不是合法的正则：${rules.pattern}`, hint: '修正正则源码；不需要写首尾的 ^ 与 $' })
      }
    }
  }

  // 联动：引用必须存在、不能引用自己、不能成环
  const edges = new Map<string, string[]>()
  for (const field of resource.fields) {
    const deps = field.form === false || field.form === undefined ? [] : (field.form.dependsOn ?? [])
    const valid: string[] = []
    deps.forEach((dep, index) => {
      const at = locate(field.id, 'form')
      const path = join(join(at.path, 'dependsOn'), index)
      if (dep === field.id) report({ file: at.file, path }, { code: 'VSA_E_CYCLE', message: `字段 "${field.id}" 依赖了自己`, hint: '从 dependsOn 中删除自身' })
      else if (!byId.has(dep)) report({ file: at.file, path }, { code: 'VSA_E_UNKNOWN_REF', message: `联动引用了不存在的字段 "${dep}"`, hint: 'dependsOn 只能引用同一资源中声明过的字段' }, { value: dep, options: ids })
      else valid.push(dep)
    })
    edges.set(field.id, valid)
  }
  for (const cycle of findCycles(edges)) {
    const first = cycle[0] ?? ''
    const at = locate(first, 'form')
    report(
      { file: at.file, path: join(at.path, 'dependsOn') },
      { code: 'VSA_E_CYCLE', message: `字段联动成环：${[...cycle, first].join(' → ')}`, hint: '去掉环上任意一条依赖；联动只能单向传递' },
    )
  }
}

/** 找出依赖图中的全部环。每个环从字典序最小的节点开始输出，结果稳定。 */
export function findCycles(edges: ReadonlyMap<string, readonly string[]>): string[][] {
  const cycles = new Map<string, string[]>()
  const state = new Map<string, 'visiting' | 'done'>()
  const stack: string[] = []
  const visit = (node: string): void => {
    state.set(node, 'visiting')
    stack.push(node)
    for (const next of [...(edges.get(node) ?? [])].sort()) {
      if (state.get(next) === 'visiting') {
        const cycle = stack.slice(stack.indexOf(next))
        const start = cycle.indexOf([...cycle].sort()[0] ?? '')
        const rotated = [...cycle.slice(start), ...cycle.slice(0, start)]
        cycles.set(rotated.join('>'), rotated)
      } else if (!state.has(next)) visit(next)
    }
    stack.pop()
    state.set(node, 'done')
  }
  for (const node of [...edges.keys()].sort()) if (!state.has(node)) visit(node)
  return [...cycles.values()]
}

const IMPLICIT_ACTIONS: readonly ImplicitAction[] = ['create', 'edit']

function compileViews(resource: ResourceDef, baseFile: string, views: Group['views'], project: string | null, removed: ReadonlySet<string>, out: Diagnostic[]): CompiledView[] {
  const byId = new Map(resource.fields.map((f) => [f.id, f]))
  const ids = resource.fields.map((f) => f.id)
  const actions = (resource.actions ?? []).map(compileAction)
  const scenes = buildScenes(resource)
  const result: CompiledView[] = [{ id: 'main', label: resource.label, main: true, order: 0, file: baseFile, columns: scenes.list, filters: scenes.filter, actions, implicit: IMPLICIT_ACTIONS }]
  const seen = new Map<string, string>()
  for (const { file, def } of views) {
    const c = new Checker(file)
    const first = seen.get(def.id)
    if (first) c.report('VSA_E_DUPLICATE_ID', 'id', `视图 id "${def.id}" 已在 ${first} 中声明`, '同一资源内视图 id 必须唯一')
    seen.set(def.id, file)
    const missing = (id: string): string => (removed.has(id) && project ? `（已被项目 ${project} 移除）` : '')
    const columns = def.columns.flatMap((column, index) => {
      const id = typeof column === 'string' ? column : column.id
      const field = byId.get(id)
      if (!field) {
        c.report('VSA_E_UNKNOWN_REF', join('columns', index), `第 ${index + 1} 列引用了不存在的字段 "${id}"${missing(id)}`, `改成资源 ${resource.id} 中的字段 id`, { value: id, options: ids })
        return []
      }
      return [listColumn(field, typeof column === 'string' ? undefined : column)]
    })
    const filters = (def.filters ?? scenes.filter.map((f) => f.id)).flatMap((id, index) => {
      const field = byId.get(id)
      if (!field) {
        c.report('VSA_E_UNKNOWN_REF', join('filters', index), `筛选引用了不存在的字段 "${id}"${missing(id)}`, `改成资源 ${resource.id} 中的字段 id`, { value: id, options: ids })
        return []
      }
      const item = filterItem(field)
      if (!item) {
        c.report('VSA_E_UNKNOWN_REF', join('filters', index), `字段 "${id}" 没有声明筛选投影`, `在字段 ${id} 上写 filter: { op: ... }，或从视图的 filters 中删除`)
        return []
      }
      return [item]
    })
    const actionIds = actions.map((a) => a.id)
    const viewActions = (def.actions ?? actionIds).flatMap((id, index) => {
      const action = actions.find((a) => a.id === id)
      if (!action) {
        // create / edit 没有声明时由框架提供，视图可以直接列出它们。
        if ((IMPLICIT_ACTIONS as readonly string[]).includes(id)) return []
        c.report('VSA_E_UNKNOWN_REF', join('actions', index), `视图引用了不存在的动作 "${id}"`, `改成资源 ${resource.id} 中的动作 id，或框架提供的 create、edit`, { value: id, options: [...actionIds, ...IMPLICIT_ACTIONS] })
        return []
      }
      return [action]
    })
    out.push(...c.diagnostics)
    const implicit = def.actions ? IMPLICIT_ACTIONS.filter((id) => def.actions?.includes(id)) : IMPLICIT_ACTIONS
    result.push({ id: def.id, label: def.label, main: false, order: def.order ?? 100, file, columns, filters, actions: viewActions, implicit })
  }
  const [main, ...rest] = result
  rest.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  return main ? [main, ...rest] : rest
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

/**
 * 校验并编译全部模型文件，生成页面计划。
 *
 * 结果与 entries 的顺序无关：资源按菜单 order、再按 id 排序，诊断按文件与路径排序。
 * options.project 选择要应用的项目覆盖；全部项目文件无论是否选用都做结构校验。
 *
 * @example
 * const result = compileModel([{ file: 'model/product/model.ts', value: product }], ['product'], { project: 'east' })
 * if (!result.ok) console.error(result.diagnostics.map(formatDiagnostic).join('\n\n'))
 */
export function compileModel(entries: readonly ModelEntry[], providerKeys: readonly string[], options: CompileOptions = {}): CompileResult {
  const project = options.project ?? null
  const diagnostics: Diagnostic[] = []
  const groups = new Map<string, Group>()
  const group = (dir: string): Group => {
    const existing = groups.get(dir)
    if (existing) return existing
    const created: Group = { views: [], projects: new Map() }
    groups.set(dir, created)
    return created
  }

  const sorted = entries.map((e) => ({ file: e.file.replace(/\\/g, '/').replace(/^\.?\//, ''), value: e.value })).sort((a, b) => a.file.localeCompare(b.file))
  for (const { file, value } of sorted) {
    const kind = classifyModelFile(file)
    const c = new Checker(file)
    if (!kind) {
      c.report('VSA_E_MODEL_FILE', '', '无法识别的模型文件位置', '资源放在 model/<资源目录>/model.ts，视图放在 model/<资源目录>/view/<名称>.ts，项目覆盖放在 model/<资源目录>/project/<项目>.ts；名称使用小写字母、数字与连字符')
    } else if (kind.kind === 'resource') {
      const def = checkResource(c, value)
      if (def) group(kind.dir).resource = { file, def }
      else if (isObject(value) && typeof value['provider'] === 'string' && !providerKeys.includes(value['provider'])) {
        // 结构有错时仍报告 provider 缺失，一次给出全部问题。
        const provider = value['provider']
        c.report('VSA_E_PROVIDER_NOT_FOUND', 'provider', `找不到数据提供器 "${provider}"`, `新建 app/api/${provider}.ts，并默认导出包含 list 方法的对象`, { value: provider, options: providerKeys })
      }
    } else if (kind.kind === 'view') {
      const def = checkView(c, value)
      if (def) group(kind.dir).views.push({ file, def })
    } else {
      const def = checkProject(c, value)
      if (def) group(kind.dir).projects.set(kind.name, { file, def })
      else group(kind.dir).projects.set(kind.name, { file, def: {} })
    }
    diagnostics.push(...c.diagnostics)
  }

  const projects = [...new Set([...groups.values()].flatMap((g) => [...g.projects.keys()]))].sort()
  if (project !== null && !projects.includes(project)) {
    diagnostics.push(
      createDiagnostic({
        code: 'VSA_E_PROJECT_NOT_FOUND',
        file: 'config/config.default.ts',
        path: 'project',
        message: `没有任何资源声明项目 "${project}" 的覆盖`,
        hint: projects.length ? `可用的项目：${projects.join('、')}；或把 project 设为 null 只用基础定义` : '新建 model/<资源>/project/<项目>.ts，或把 project 设为 null',
        near: { value: project, options: projects },
      }),
    )
  }

  const resources: CompiledResource[] = []
  for (const [dir, g] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    if (!g.resource) {
      const orphan = g.views[0]?.file ?? [...g.projects.values()][0]?.file
      if (orphan && !diagnostics.some((d) => d.file === `model/${dir}/model.ts`)) {
        diagnostics.push(createDiagnostic({ code: 'VSA_E_UNKNOWN_REF', file: orphan, path: '', message: `目录 model/${dir}/ 下没有资源定义 model.ts`, hint: `新建 model/${dir}/model.ts，或把文件移到对应资源的目录下` }))
      }
      continue
    }
    const { file: baseFile, def: base } = g.resource
    const override = project ? g.projects.get(project) : undefined
    const merge = override ? applyProject(base, baseFile, override.def, override.file) : baseMerge(base, baseFile)
    diagnostics.push(...merge.diagnostics)
    if (merge.diagnostics.length > 0) continue

    const before = diagnostics.length
    checkReferences(merge, baseFile, providerKeys, diagnostics, options.pageKeys)
    const removed = new Set(base.fields.map((f) => f.id).filter((id) => !merge.resource.fields.some((f) => f.id === id)))
    const views = compileViews(merge.resource, baseFile, g.views, project, removed, diagnostics)
    if (diagnostics.length > before) continue

    const resource = merge.resource
    resources.push({
      id: resource.id,
      label: resource.label,
      identity: resource.identity,
      provider: resource.provider,
      file: baseFile,
      project: override ? project : null,
      menu: {
        path: resource.menu.path,
        label: resource.menu.label ?? resource.label,
        icon: resource.menu.icon ?? 'list',
        order: resource.menu.order ?? 0,
        parent: resource.menu.parent ?? null,
        ability: resource.menu.ability ?? null,
      },
      fields: resource.fields,
      sources: merge.sources,
      scenes: buildScenes(resource),
      actions: (resource.actions ?? []).map(compileAction),
      views,
      page: resource.page ?? null,
      aside: resource.aside ?? null,
    })
  }

  // 跨资源：id、菜单路径唯一；菜单上级存在且无环
  const ids = new Map<string, string>()
  const paths = new Map<string, string>()
  for (const resource of [...resources].sort((a, b) => a.file.localeCompare(b.file))) {
    const firstId = ids.get(resource.id)
    if (firstId) diagnostics.push(createDiagnostic({ code: 'VSA_E_DUPLICATE_ID', file: resource.file, path: 'id', message: `资源 id "${resource.id}" 已在 ${firstId} 中声明`, hint: '资源 id 必须全局唯一' }))
    else ids.set(resource.id, resource.file)
    const firstPath = paths.get(resource.menu.path)
    if (firstPath) diagnostics.push(createDiagnostic({ code: 'VSA_E_MENU_PATH', file: resource.file, path: 'menu.path', message: `菜单路径 "${resource.menu.path}" 已被 ${firstPath} 使用`, hint: '每个资源的菜单路径必须唯一' }))
    else paths.set(resource.menu.path, resource.file)
  }
  const parents = new Map<string, string[]>()
  for (const resource of resources) {
    const parent = resource.menu.parent
    if (parent === null) continue
    if (!ids.has(parent)) {
      diagnostics.push(createDiagnostic({ code: 'VSA_E_UNKNOWN_REF', file: resource.file, path: 'menu.parent', message: `上级菜单 "${parent}" 不是已声明的资源`, hint: 'parent 写另一个资源的 id', near: { value: parent, options: [...ids.keys()] } }))
    } else parents.set(resource.id, [parent])
  }
  for (const cycle of findCycles(parents)) {
    const first = resources.find((r) => r.id === cycle[0])
    diagnostics.push(createDiagnostic({ code: 'VSA_E_CYCLE', file: first?.file ?? '', path: 'menu.parent', message: `菜单上级成环：${[...cycle, cycle[0]].join(' → ')}`, hint: '去掉环上任意一个 parent' }))
  }

  if (diagnostics.length > 0) {
    diagnostics.sort((a, b) => a.file.localeCompare(b.file) || a.path.localeCompare(b.path, 'en', { numeric: true }) || a.code.localeCompare(b.code))
    return { ok: false, diagnostics }
  }
  resources.sort((a, b) => a.menu.order - b.menu.order || a.id.localeCompare(b.id))
  return { ok: true, model: deepFreeze({ resources, projects }), diagnostics: [] }
}
