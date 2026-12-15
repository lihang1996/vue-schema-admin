import { formatCell, type FormatContext } from '../../../../core/format'
import type { RangeValue } from '../../../../core/query'
import type { FilterPlanItem } from '../../../../core/types'

function one(item: FilterPlanItem, value: unknown, ctx: FormatContext): string {
  if (item.field.kind === 'datetime') return String(value)
  if (item.field.kind === 'boolean') return value === true ? (item.field.trueText ?? '是') : (item.field.falseText ?? '否')
  return formatCell(item.field, value, ctx).text
}

/**
 * 已应用条件的文字说明，例如「售价 ¥10.00 至 ¥50.00」「状态 启用、低库存」。用于条件胶囊与「无匹配」说明。
 */
export function describeFilter(item: FilterPlanItem, value: unknown, ctx: FormatContext): string {
  if (Array.isArray(value)) return `${item.label} ${value.map((v) => one(item, v, ctx)).join('、')}`
  if (typeof value === 'object' && value !== null && 'from' in value) {
    const range = value as RangeValue
    if (range.from !== null && range.to !== null) return `${item.label} ${one(item, range.from, ctx)} 至 ${one(item, range.to, ctx)}`
    if (range.from !== null) return `${item.label} ≥ ${one(item, range.from, ctx)}`
    return `${item.label} ≤ ${one(item, range.to, ctx)}`
  }
  const prefix = item.op === 'contains' ? '包含' : item.op === 'gte' ? '≥' : item.op === 'lte' ? '≤' : ''
  return `${item.label} ${prefix ? `${prefix} ` : ''}${one(item, value, ctx)}`
}
