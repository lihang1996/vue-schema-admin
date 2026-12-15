import type { RuleError } from '../../../../core/rules'
import type { EnumOption, FormPlan, FormPlanItem } from '../../../../core/types'

/** 远程候选的状态。 */
export interface OptionState {
  readonly options: readonly EnumOption[] | null
  readonly busy: boolean
  readonly error: string | null
}

/** 版本冲突时某字段的原值与服务端最新值（显示文本）。 */
export interface ConflictHint {
  readonly original: string
  readonly latest: string
}

export interface FormSection {
  readonly id: string
  readonly label: string
  readonly items: readonly FormPlanItem[]
  /** 本区块的错误数，抽屉顶部的区块锚点上显示。 */
  readonly errors: number
}

/** 按 form.group 分区块，保持字段的首次出现顺序。 */
export function formSections(plan: FormPlan, errors: Readonly<Record<string, RuleError>>, prefix: string): FormSection[] {
  const groups = new Map<string, FormPlanItem[]>()
  for (const item of plan.fields) {
    const list = groups.get(item.group) ?? []
    list.push(item)
    groups.set(item.group, list)
  }
  return [...groups].map(([label, items], index) => ({
    id: `${prefix}-s${index}`,
    label,
    items,
    errors: items.filter((item) => errors[item.id]).length,
  }))
}
