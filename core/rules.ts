/**
 * 字段规则到校验函数（technical-design §8.3）。前端只需 8 类规则：
 * 必填、类型、枚举成员、最小、最大、最短、最长、格式。
 *
 * 单个字段按优先级只报告第一条失败（必填与类型优先，其次范围与格式）；
 * 整张表单逐字段全部校验，不因第一个字段失败而停止。
 */
import { formatMinorUnits } from './format'
import type { FieldDef, FormPlan } from './types'

export type RuleCode = 'required' | 'type' | 'oneOf' | 'min' | 'max' | 'minLength' | 'maxLength' | 'pattern'

export interface RuleError {
  readonly code: RuleCode
  readonly message: string
}

/** 把规则里的正则源码编译为整体匹配的正则；源码非法时返回 null。 */
export function compilePattern(source: string): RegExp | null {
  try {
    return new RegExp(`^(?:${source})$`, 'u')
  } catch {
    return null
  }
}

/** 空值：未提供、null、空字符串。0 与 false 是合法数据，不算空。 */
export function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

function typeError(field: FieldDef, value: unknown): string | null {
  switch (field.kind) {
    case 'id':
    case 'text':
      return typeof value === 'string' ? null : `${field.label}必须是文本`
    case 'integer':
      return typeof value === 'number' && Number.isSafeInteger(value) ? null : `${field.label}必须是整数`
    case 'money':
      return typeof value === 'number' && Number.isSafeInteger(value) ? null : `${field.label}必须是金额（最小单位的整数）`
    case 'enum':
      if (field.multiple === true) return Array.isArray(value) && value.every((item) => typeof item === 'string') ? null : `${field.label}必须是选项值的列表`
      return typeof value === 'string' ? null : `${field.label}必须是选项值`
    case 'boolean':
      return typeof value === 'boolean' ? null : `${field.label}必须是“是”或“否”`
    case 'datetime':
      return typeof value === 'string' && !Number.isNaN(Date.parse(value)) && /[zZ]|[+-]\d{2}:?\d{2}$/.test(value)
        ? null
        : `${field.label}必须是带时区的时间`
  }
}

function amount(field: FieldDef, minor: number): string {
  return field.kind === 'money' ? (formatMinorUnits(minor, field.currency, field.scale) ?? String(minor)) : String(minor)
}

/**
 * 校验一个值。返回第一条失败的规则，全部通过时返回 null。
 *
 * @example
 * checkValue(priceField, 4990, { required: true }) // null
 * checkValue(priceField, undefined, { required: true }) // { code: 'required', message: '售价必填' }
 */
export function checkValue(
  field: FieldDef,
  value: unknown,
  options: { readonly required: boolean; readonly choices?: readonly { readonly value: string }[] | undefined },
): RuleError | null {
  // 多选的空数组是合法数据（清空已选），只在必填时报错。
  const emptyList = Array.isArray(value) && value.length === 0
  if (isEmpty(value) || emptyList) return options.required ? { code: 'required', message: `${field.label}必填` } : null

  const wrongType = typeError(field, value)
  if (wrongType) return { code: 'type', message: wrongType }

  if (field.kind === 'enum') {
    // 远程候选：调用方传入当前加载到的候选；没有传入时只做类型检查，由服务端兜底。
    const choices = options.choices ?? (field.source === 'provider' ? null : field.options)
    const values = Array.isArray(value) ? (value as readonly string[]) : [value as string]
    if (choices && !values.every((item) => choices.some((option) => option.value === item))) {
      return { code: 'oneOf', message: `${field.label}不是可选的值` }
    }
  }

  const rules = field.rules
  if (!rules) return null
  if (typeof value === 'number') {
    if (rules.min !== undefined && value < rules.min) return { code: 'min', message: `${field.label}不能小于 ${amount(field, rules.min)}` }
    if (rules.max !== undefined && value > rules.max) return { code: 'max', message: `${field.label}不能大于 ${amount(field, rules.max)}` }
  }
  if (typeof value === 'string') {
    const length = [...value].length
    if (rules.minLength !== undefined && length < rules.minLength) return { code: 'minLength', message: `${field.label}至少 ${rules.minLength} 个字` }
    if (rules.maxLength !== undefined && length > rules.maxLength) return { code: 'maxLength', message: `${field.label}最多 ${rules.maxLength} 个字` }
    if (rules.pattern !== undefined && !compilePattern(rules.pattern)?.test(value)) {
      return { code: 'pattern', message: rules.patternMessage ?? `${field.label}格式不正确` }
    }
  }
  return null
}

/**
 * 按表单计划校验全部可编辑字段，返回 字段 id → 错误；只读字段不校验。
 *
 * @example
 * validateForm(resource.scenes.create, { name: '', price: 4990 }) // { name: { code: 'required', message: '商品名称必填' } }
 */
export function validateForm(plan: FormPlan, values: Readonly<Record<string, unknown>>): Record<string, RuleError> {
  const errors: Record<string, RuleError> = {}
  for (const item of plan.fields) {
    if (item.mode !== 'editable') continue
    const error = checkValue(item.field, values[item.id], { required: item.required })
    if (error) errors[item.id] = error
  }
  return errors
}
