/**
 * 权限裁剪（technical-design §11.2）：按当前身份的能力，从编译好的资源计划中移除不可见的部分。
 *
 * 前端裁剪只决定用户看到什么；数据范围与写入校验必须由服务端落实。
 * 公共逻辑只认能力键，不认识任何角色名。
 */
import type { CompiledAction, CompiledColumn, CompiledResource, CompiledView, DetailGroup, FieldDef, FilterPlanItem, FormPlan } from './types'

/** 能力判断：宿主把角色、部门、组织层级映射成能力键。 */
export type Can = (ability: string) => boolean

export interface AccessPlan {
  /** 能否打开该资源（菜单与深链接）。 */
  readonly visible: boolean
  /** 打开被拒绝时所需的能力。 */
  readonly required: string | null
  readonly filter: readonly FilterPlanItem[]
  readonly list: readonly CompiledColumn[]
  readonly create: FormPlan
  readonly edit: FormPlan
  readonly detail: readonly DetailGroup[]
  readonly actions: readonly CompiledAction[]
  readonly views: readonly CompiledView[]
  /** 当前身份不可读的字段 id。 */
  readonly hidden: readonly string[]
}

/** 由能力列表生成判断函数；包含 '*' 表示全部能力。 */
export function canFrom(abilities: Iterable<string>): Can {
  const set = new Set(abilities)
  return set.has('*') ? () => true : (ability) => set.has(ability)
}

export function canRead(field: FieldDef, can: Can): boolean {
  return field.ability?.read === undefined || can(field.ability.read)
}

export function canWrite(field: FieldDef, can: Can): boolean {
  return canRead(field, can) && (field.ability?.write === undefined || can(field.ability.write))
}

function restrictForm(plan: FormPlan, can: Can, scene: 'create' | 'edit'): FormPlan {
  const fields = plan.fields.flatMap((item) => {
    if (!canRead(item.field, can)) return []
    if (item.mode === 'editable' && !canWrite(item.field, can)) {
      // 新增时无权写的字段不出现；编辑时显示为只读并写明所需能力。
      if (scene === 'create') return []
      return [{ ...item, mode: 'readonly' as const, required: false, lock: item.field.ability?.write ?? null }]
    }
    return [item]
  })
  return { fields, writable: fields.filter((item) => item.mode === 'editable').map((item) => item.id) }
}

/**
 * 按能力裁剪一个资源的全部场景、动作与视图。
 *
 * @example
 * const plan = applyAccess(resource, canFrom(session.abilities))
 * if (!plan.visible) showForbidden(plan.required)
 */
export function applyAccess(resource: CompiledResource, can: Can): AccessPlan {
  const required = resource.menu.ability
  const visible = required === null || can(required)
  const readable = (field: FieldDef) => canRead(field, can)
  const actions = resource.actions.filter((action) => can(action.ability))
  const allowed = new Set(actions.map((a) => a.id))
  return {
    visible,
    required,
    filter: resource.scenes.filter.filter((item) => readable(item.field)),
    list: resource.scenes.list.filter((column) => readable(column.field)),
    create: restrictForm(resource.scenes.create, can, 'create'),
    edit: restrictForm(resource.scenes.edit, can, 'edit'),
    detail: resource.scenes.detail.map((group) => ({ ...group, fields: group.fields.filter(readable) })).filter((group) => group.fields.length > 0),
    actions,
    views: resource.views.map((view) => ({
      ...view,
      columns: view.columns.filter((column) => readable(column.field)),
      filters: view.filters.filter((item) => readable(item.field)),
      actions: view.actions.filter((action) => allowed.has(action.id)),
    })),
    hidden: resource.fields.filter((field) => !readable(field)).map((field) => field.id),
  }
}

/**
 * 只保留可写字段（A03）：提交时按“当前”能力重算，旧草稿里已失去权限的字段被丢弃并报告。
 *
 * @example
 * const { values, dropped } = pickWritable(applyAccess(resource, can).edit, draft)
 * if (dropped.length) notify(`${dropped.join('、')} 已无修改权限，未提交`)
 */
export function pickWritable(plan: FormPlan, draft: Readonly<Record<string, unknown>>): { values: Record<string, unknown>; dropped: string[] } {
  const writable = new Set(plan.writable)
  const values: Record<string, unknown> = {}
  const dropped: string[] = []
  for (const [key, value] of Object.entries(draft)) {
    if (writable.has(key)) values[key] = value
    else dropped.push(key)
  }
  return { values, dropped }
}
