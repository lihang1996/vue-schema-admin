/**
 * 项目覆盖合并（technical-design §7.1）。按稳定 id 匹配：
 * - 基础有、覆盖无：保留；两边同 id：逐属性合并，未写的属性继承，写 null 删除该属性；
 * - 覆盖有、基础无：追加到末尾（必须是完整定义）；
 * - 移除与移动必须显式声明；
 * - 每个属性记录来源文件；同一文件内两处修改同一属性报冲突，不让书写顺序决定胜负；
 * - 合并后不得残留与新定义不相容的配置（例如改了 kind 却留着旧类型的 currency）。
 * 基础定义不会被修改：合并在副本上进行。
 */
import type { Diagnostic, FieldDef, ProjectDef, ResourceDef } from './types'
import { Checker, checkAction, checkField, checked, isObject, join, type Obj } from './validate'

/** 逐层合并（而不是整体替换）的嵌套属性。 */
const NESTED = new Set(['filter', 'list', 'form', 'detail', 'rules', 'ability'])

export interface Location {
  readonly file: string
  readonly path: string
}

export interface MergeResult {
  readonly resource: ResourceDef
  /** 字段 id、action:<id>、$resource → 属性名 → 来源文件。 */
  readonly sources: Record<string, Record<string, string>>
  /** 某个字段属性在源文件中的位置，供引用诊断定位。 */
  locate(fieldId: string, prop: string): Location
  readonly diagnostics: readonly Diagnostic[]
}

function propsOf(obj: object, file: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of Object.keys(obj)) out[key] = file
  return out
}

function indexMap(list: readonly { readonly id: string }[]): Map<string, number> {
  return new Map(list.map((item, index) => [item.id, index]))
}

/** 没有项目覆盖时的“合并”：全部来源记为基础文件。 */
export function baseMerge(base: ResourceDef, baseFile: string): MergeResult {
  const sources: Record<string, Record<string, string>> = { $resource: propsOf(base, baseFile) }
  for (const field of base.fields) sources[field.id] = propsOf({ ...field }, baseFile)
  for (const action of base.actions ?? []) sources[`action:${action.id}`] = propsOf({ ...action }, baseFile)
  const positions = indexMap(base.fields)
  return {
    resource: base,
    sources,
    locate: (fieldId, prop) => ({ file: baseFile, path: join(join('fields', positions.get(fieldId) ?? 0), prop) }),
    diagnostics: [],
  }
}

/** 逐属性合并；值为 null 表示删除。嵌套投影逐层合并，其余属性整体替换。 */
function mergeProps(base: Obj, patch: Obj): Obj {
  const out: Obj = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id') continue
    if (value === null) {
      Reflect.deleteProperty(out, key)
    } else if (NESTED.has(key) && isObject(value) && isObject(base[key])) {
      out[key] = mergeProps(base[key], value)
    } else {
      out[key] = value
    }
  }
  return out
}

/**
 * 把一个项目覆盖合并到基础资源上。
 *
 * @example
 * const merged = applyProject(product, 'model/product/model.ts', east, 'model/product/project/east.ts')
 * merged.resource.fields.map((f) => f.id) // ['id', 'name', 'stock', 'status']
 * merged.sources['price'] // undefined：已被移除
 */
export function applyProject(base: ResourceDef, baseFile: string, project: ProjectDef, projectFile: string): MergeResult {
  const c = new Checker(projectFile)
  const initial = baseMerge(base, baseFile)
  const sources: Record<string, Record<string, string>> = {}
  for (const [key, value] of Object.entries(initial.sources)) sources[key] = { ...value }

  const basePositions = indexMap(base.fields)
  const patchPositions = new Map<string, number>()
  const fields = new Map<string, Obj>(base.fields.map((field) => [field.id, { ...field }]))
  const order = base.fields.map((field) => field.id)
  const written = new Map<string, Set<string>>()

  const conflictCheck = (key: string, patch: Obj, at: string): void => {
    const seen = written.get(key) ?? new Set<string>()
    for (const prop of Object.keys(patch)) {
      if (prop === 'id') continue
      if (seen.has(prop)) c.report('VSA_E_OVERRIDE_CONFLICT', join(at, prop), `同一项目里 "${key}" 的 ${prop} 被修改了两次`, '合并成一处修改，不依赖书写顺序决定结果')
      seen.add(prop)
    }
    written.set(key, seen)
  }

  // 字段补丁
  ;(project.fields ?? []).forEach((patch, index) => {
    const at = join('fields', index)
    const id = patch.id
    const current = fields.get(id)
    conflictCheck(id, patch, at)
    if (!patchPositions.has(id)) patchPositions.set(id, index)
    if (current) {
      const baseKind = current['kind'] as FieldDef['kind']
      const before = c.diagnostics.length
      checkField(c, patch, at, 'patch', baseKind)
      if (c.diagnostics.length > before) return
      const merged = mergeProps(current, patch)
      // 残留检查：合并结果必须是合法的完整字段。
      const probe = new Checker(projectFile)
      checkField(probe, merged, at, 'full')
      for (const d of probe.diagnostics) {
        const leftover = d.path.slice(at.length + 1)
        c.report(
          'VSA_E_OVERRIDE_RESIDUE',
          d.path,
          `覆盖后字段 "${id}" 残留了不相容的配置：${d.message}`,
          `在覆盖里写 ${leftover.split('.')[0] ?? leftover}: null 删除它，或同时改写为相容的值`,
        )
      }
      if (probe.diagnostics.length > 0) return
      fields.set(id, merged)
      const record = sources[id] ?? {}
      for (const key of Object.keys(patch)) {
        if (key === 'id') continue
        if (patch[key] === null) Reflect.deleteProperty(record, key)
        else record[key] = projectFile
      }
      sources[id] = record
    } else {
      const before = c.diagnostics.length
      checkField(c, patch, at, 'full')
      if (c.diagnostics.length > before) return
      fields.set(id, { ...patch })
      order.push(id)
      sources[id] = propsOf(patch, projectFile)
    }
  })

  // 显式移除
  const removedFields = new Set<string>()
  ;(project.remove?.fields ?? []).forEach((id, index) => {
    const at = join(join('remove', 'fields'), index)
    if (!fields.has(id)) {
      c.report('VSA_E_UNKNOWN_REF', at, `要移除的字段 "${id}" 不存在`, '只能移除基础资源或本覆盖中声明过的字段', { value: id, options: order })
      return
    }
    if (id === base.identity) {
      c.report('VSA_E_OVERRIDE_FORBIDDEN', at, `不能移除主键字段 "${id}"`, '主键决定记录身份，项目覆盖只能改它的文案与投影')
      return
    }
    if (written.has(id)) c.report('VSA_E_OVERRIDE_CONFLICT', at, `字段 "${id}" 既被覆盖又被移除`, '二选一：删掉对它的覆盖，或不再移除')
    removedFields.add(id)
  })
  for (const id of removedFields) {
    fields.delete(id)
    Reflect.deleteProperty(sources, id)
    order.splice(order.indexOf(id), 1)
  }

  // 显式移动，按书写顺序执行
  const moved = new Set<string>()
  ;(project.move ?? []).forEach((step, index) => {
    const at = join('move', index)
    const anchor = 'after' in step ? step.after : step.before
    const anchorKey = 'after' in step ? 'after' : 'before'
    for (const [key, id] of [['field', step.field], [anchorKey, anchor]] as const) {
      if (!fields.has(id)) {
        c.report('VSA_E_UNKNOWN_REF', join(at, key), `字段 "${id}" 不存在${removedFields.has(id) ? '（已被本覆盖移除）' : ''}`, '移动只能引用合并后仍存在的字段', { value: id, options: order })
        return
      }
    }
    if (step.field === anchor) {
      c.report('VSA_E_INVALID_VALUE', at, `字段 "${step.field}" 不能相对自己移动`, `把 ${anchorKey} 改成另一个字段`)
      return
    }
    if (moved.has(step.field)) {
      c.report('VSA_E_OVERRIDE_CONFLICT', join(at, 'field'), `字段 "${step.field}" 被移动了两次`, '合并成一次移动')
      return
    }
    moved.add(step.field)
    order.splice(order.indexOf(step.field), 1)
    const target = order.indexOf(anchor)
    order.splice(anchorKey === 'after' ? target + 1 : target, 0, step.field)
    const record = sources[step.field] ?? {}
    record['$position'] = projectFile
    sources[step.field] = record
  })

  // 动作补丁与移除
  const actions = new Map<string, Obj>((base.actions ?? []).map((action) => [action.id, { ...action }]))
  const actionOrder = (base.actions ?? []).map((action) => action.id)
  ;(project.actions ?? []).forEach((patch, index) => {
    const at = join('actions', index)
    const key = `action:${patch.id}`
    conflictCheck(key, patch, at)
    const current = actions.get(patch.id)
    const before = c.diagnostics.length
    checkAction(c, patch, at, current ? 'patch' : 'full')
    if (c.diagnostics.length > before) return
    if (current) {
      actions.set(patch.id, mergeProps(current, patch))
      const record = sources[key] ?? {}
      for (const prop of Object.keys(patch)) if (prop !== 'id') record[prop] = projectFile
      sources[key] = record
    } else {
      actions.set(patch.id, { ...patch })
      actionOrder.push(patch.id)
      sources[key] = propsOf(patch, projectFile)
    }
  })
  ;(project.remove?.actions ?? []).forEach((id, index) => {
    const at = join(join('remove', 'actions'), index)
    if (!actions.has(id)) {
      c.report('VSA_E_UNKNOWN_REF', at, `要移除的动作 "${id}" 不存在`, '只能移除基础资源或本覆盖中声明过的动作', { value: id, options: actionOrder })
      return
    }
    if (written.has(`action:${id}`)) c.report('VSA_E_OVERRIDE_CONFLICT', at, `动作 "${id}" 既被覆盖又被移除`, '二选一：删掉对它的覆盖，或不再移除')
    actions.delete(id)
    Reflect.deleteProperty(sources, `action:${id}`)
    actionOrder.splice(actionOrder.indexOf(id), 1)
  })

  // 资源级展示属性
  const resourceSources = sources['$resource'] ?? {}
  let menu = base.menu
  if (project.label !== undefined) resourceSources['label'] = projectFile
  if (project.menu) {
    menu = { ...base.menu, ...project.menu }
    for (const key of Object.keys(project.menu)) resourceSources[`menu.${key}`] = projectFile
  }
  sources['$resource'] = resourceSources

  const mergedFields = order.map((id) => fields.get(id)).filter((f): f is Obj => f !== undefined)
  const mergedActions = actionOrder.map((id) => actions.get(id)).filter((a): a is Obj => a !== undefined)
  const candidate: Obj = {
    ...base,
    label: project.label ?? base.label,
    menu,
    fields: mergedFields,
    ...(mergedActions.length > 0 || base.actions ? { actions: mergedActions } : {}),
  }
  const resource = checked<ResourceDef>(candidate) ? candidate : base

  return {
    resource,
    sources,
    locate(fieldId, prop) {
      const file = sources[fieldId]?.[prop] ?? sources[fieldId]?.['id'] ?? baseFile
      const index = file === projectFile ? patchPositions.get(fieldId) : basePositions.get(fieldId)
      return { file, path: join(join('fields', index ?? 0), prop) }
    },
    diagnostics: c.diagnostics,
  }
}
