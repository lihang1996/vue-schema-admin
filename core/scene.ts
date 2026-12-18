/**
 * 五场景投影（technical-design §6.3）。每个场景按固定顺序计算：
 * 场景选择 → 可见性检查 → 控件分配 → 约束绑定 → 可写集合计算。
 * 筛选的必填性单独定义：表单的 required 不会进入筛选，筛选的 required 也不影响列表打开。
 */
import type {
  ActionDef,
  CompiledAction,
  CompiledColumn,
  ControlKey,
  DetailGroup,
  FieldDef,
  FilterOp,
  FilterPlanItem,
  FormPlan,
  FormPlanItem,
  ResourceDef,
  ScenePlan,
} from './types'

const FORM_CONTROL: Readonly<Record<FieldDef['kind'], ControlKey>> = {
  id: 'text',
  text: 'text',
  integer: 'integer',
  money: 'money',
  enum: 'select',
  boolean: 'switch',
  datetime: 'datetime',
}

/** 筛选控件由运算符决定：区间用 range，多选用 multi-select，其余同表单控件。 */
export function filterControl(field: FieldDef, op: FilterOp): ControlKey {
  if (op === 'between') return 'range'
  if (op === 'in') return field.kind === 'enum' ? 'multi-select' : 'text'
  return formControl(field)
}

/** 表单控件：多选枚举用 multi-select，其余按类型分配。 */
export function formControl(field: FieldDef): ControlKey {
  return field.kind === 'enum' && field.multiple === true ? 'multi-select' : FORM_CONTROL[field.kind]
}

/** 默认区块标题。 */
export const DEFAULT_GROUP = '基本信息'

export function listColumn(field: FieldDef, override?: { readonly width?: number; readonly align?: 'left' | 'right' }): CompiledColumn {
  const list = field.list === false || field.list === undefined ? {} : field.list
  const numeric = field.kind === 'integer' || field.kind === 'money'
  return {
    id: field.id,
    label: field.label,
    align: override?.align ?? list.align ?? (numeric ? 'right' : 'left'),
    width: override?.width ?? list.width ?? null,
    sortable: list.sortable ?? false,
    field,
  }
}

export function filterItem(field: FieldDef): FilterPlanItem | null {
  if (!field.filter) return null
  return {
    id: field.id,
    label: field.label,
    op: field.filter.op,
    required: field.filter.required ?? false,
    sensitive: field.filter.sensitive ?? false,
    control: filterControl(field, field.filter.op),
    field,
  }
}

function formPlan(resource: ResourceDef, scene: 'create' | 'edit'): FormPlan {
  const items: FormPlanItem[] = []
  for (const field of resource.fields) {
    // 1. 场景选择
    const form = field.form
    if (form === false) continue
    // 2. 可见性检查
    const isIdentity = field.id === resource.identity
    const mode = scene === 'create' ? (form?.create ?? (isIdentity ? 'hidden' : 'editable')) : (form?.edit ?? (isIdentity ? 'readonly' : 'editable'))
    if (mode === 'hidden') continue
    // 3. 控件分配
    const control = form?.control ?? formControl(field)
    // 4. 约束绑定：只读字段不要求必填；required 可只作用于一个场景；默认值只用于新增
    const declared = form?.required ?? false
    const required = mode === 'editable' && (declared === true || declared === scene)
    const defaultValue = scene === 'create' && 'default' in field ? field.default : undefined
    items.push({
      id: field.id,
      label: field.label,
      mode,
      required,
      span: form?.span ?? 12,
      control,
      default: defaultValue,
      dependsOn: form?.dependsOn ?? [],
      help: form?.help ?? null,
      group: form?.group ?? DEFAULT_GROUP,
      lock: null,
      field,
    })
  }
  // 5. 可写集合
  return { fields: items, writable: items.filter((item) => item.mode === 'editable').map((item) => item.id) }
}

function detailGroups(fields: readonly FieldDef[]): DetailGroup[] {
  const groups = new Map<string | null, FieldDef[]>([[null, []]])
  for (const field of fields) {
    if (field.detail === false) continue
    const label = field.detail?.group ?? null
    const list = groups.get(label) ?? []
    list.push(field)
    groups.set(label, list)
  }
  return [...groups].filter(([, list]) => list.length > 0).map(([label, list]) => ({ label, fields: list }))
}

/**
 * 计算资源的五场景静态计划。
 *
 * @example
 * const scenes = buildScenes(product)
 * scenes.create.writable // ['name', 'price', ...]，不含主键
 * scenes.edit.fields.find((f) => f.id === 'id')?.mode // 'readonly'
 */
export function buildScenes(resource: ResourceDef): ScenePlan {
  return {
    filter: resource.fields.map(filterItem).filter((item): item is FilterPlanItem => item !== null),
    list: resource.fields.filter((field) => field.list !== false).map((field) => listColumn(field)),
    create: formPlan(resource, 'create'),
    edit: formPlan(resource, 'edit'),
    detail: detailGroups(resource.fields),
  }
}

export function compileAction(action: ActionDef): CompiledAction {
  return { id: action.id, label: action.label, scope: action.scope, ability: action.ability, confirm: action.confirm ?? null, danger: action.danger ?? false, panel: action.panel ?? null }
}
