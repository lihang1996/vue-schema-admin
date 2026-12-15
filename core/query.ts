/**
 * 列表查询参数（technical-design §9.1、§10.3）：筛选值的校验、地址栏编码与解码、排序白名单、
 * 时间条件按业务时区转左闭右开。
 *
 * 筛选值的形状由控件决定：
 * - text：文本；id 的 in 条件为文本列表；
 * - integer / money（gte、lte、eq）：整数（金额为最小单位）；
 * - range（between）：{ from, to }，两端可空；整数与金额含边界，时间为日历日期；
 * - datetime（gte、lte）：日历日期 YYYY-MM-DD；
 * - select：选项值；multi-select：选项值列表；
 * - switch：true / false，「不限」为 undefined。
 */
import { isInvalidInput } from './form'
import type { RuleError } from './rules'
import { isCalendarDate, nextDay, startOfDay } from './time'
import type { CompiledColumn, FilterOp, FilterPlanItem } from './types'

export type FilterValues = Readonly<Record<string, unknown>>

export interface RangeValue {
  readonly from: number | string | null
  readonly to: number | string | null
}

/**
 * 交给数据提供器的条件。datetime 字段的值一律是左闭右开区间 { from, to }（带偏移的 ISO 文本，一端可为 null），
 * 例如「12 月 14 日全天」为 { from: '2026-12-14T00:00:00+08:00', to: '2026-12-15T00:00:00+08:00' }。
 */
export interface Condition {
  readonly field: string
  readonly op: FilterOp
  readonly value: unknown
}

export interface SortSpec {
  readonly field: string
  readonly dir: 'asc' | 'desc'
}

/** 地址栏里的筛选参数前缀：f.<字段 id>。 */
export const FILTER_PARAM = 'f.'
export const SORT_PARAM = 'sort'

const INT = /^-?\d+$/

function isRange(value: unknown): value is RangeValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && 'from' in value && 'to' in value
}

/** 未填写：undefined、null、''、空数组、两端都空的区间。false 与 0 是有效条件。 */
export function isBlankFilter(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true
  if (Array.isArray(value)) return value.length === 0
  if (isRange(value)) return (value.from === null || value.from === '') && (value.to === null || value.to === '')
  return false
}

/** 去掉未填写的条件。 */
export function compactFilters(values: FilterValues): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(values)) if (!isBlankFilter(value)) out[key] = value
  return out
}

/**
 * 校验筛选草稿：必填、控件解析错误、区间顺序。全部条件一起报告。
 */
export function validateFilters(items: readonly FilterPlanItem[], values: FilterValues): Record<string, RuleError> {
  const errors: Record<string, RuleError> = {}
  for (const item of items) {
    const value = values[item.id]
    const parts = isRange(value) ? [value.from, value.to] : [value]
    const bad = parts.find(isInvalidInput)
    if (bad) {
      errors[item.id] = { code: 'type', message: bad.message }
      continue
    }
    if (isBlankFilter(value)) {
      if (item.required) errors[item.id] = { code: 'required', message: `请填写${item.label}` }
      continue
    }
    if (isRange(value) && value.from !== null && value.to !== null && value.from !== '' && value.to !== '' && value.from > value.to) {
      errors[item.id] = { code: 'min', message: `${item.label}的起点不能晚于终点` }
    }
  }
  return errors
}

function encodeOne(value: unknown): string {
  if (isRange(value)) return `${value.from ?? ''}~${value.to ?? ''}`
  return String(value)
}

/**
 * 把已应用的条件写成地址栏参数。敏感条件不写入。
 *
 * @example
 * encodeFilters(items, { status: ['active', 'low'], price: { from: 1000, to: null } })
 * // { 'f.status': ['active', 'low'], 'f.price': '1000~' }
 */
export function encodeFilters(items: readonly FilterPlanItem[], values: FilterValues): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const item of items) {
    const value = values[item.id]
    if (item.sensitive || isBlankFilter(value)) continue
    out[`${FILTER_PARAM}${item.id}`] = Array.isArray(value) ? value.map(String) : encodeOne(value)
  }
  return out
}

function decodeScalar(item: FilterPlanItem, raw: string): unknown {
  const kind = item.field.kind
  if (kind === 'integer' || kind === 'money') {
    if (!INT.test(raw)) return undefined
    const n = Number(raw)
    return Number.isSafeInteger(n) ? n : undefined
  }
  if (kind === 'boolean') return raw === 'true' ? true : raw === 'false' ? false : undefined
  if (kind === 'datetime') return isCalendarDate(raw) ? raw : undefined
  if (kind === 'enum') return item.field.source === 'provider' || item.field.options.some((o) => o.value === raw) ? raw : undefined
  return raw
}

/**
 * 从地址栏恢复条件：只认识白名单内的字段与合法取值，其余丢弃（不报错，回到无条件）。
 */
export function decodeFilters(items: readonly FilterPlanItem[], query: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const item of items) {
    if (item.sensitive) continue
    const raw = query[`${FILTER_PARAM}${item.id}`]
    if (raw === undefined || raw === null) continue
    const list = (Array.isArray(raw) ? raw : [raw]).filter((v): v is string => typeof v === 'string')
    if (list.length === 0) continue
    if (item.control === 'multi-select' || (item.op === 'in' && item.field.kind !== 'enum')) {
      const values = list.map((v) => decodeScalar(item, v)).filter((v): v is string => typeof v === 'string')
      if (values.length > 0) out[item.id] = values
      continue
    }
    const text = list[0] ?? ''
    if (item.op === 'between') {
      const [from = '', to = '', ...rest] = text.split('~')
      if (rest.length > 0) continue
      const a = from === '' ? null : decodeScalar(item, from)
      const b = to === '' ? null : decodeScalar(item, to)
      if (a === undefined || b === undefined || (a === null && b === null)) continue
      out[item.id] = { from: a, to: b }
      continue
    }
    const value = decodeScalar(item, text)
    if (value !== undefined) out[item.id] = value
  }
  return out
}

/**
 * 条件 → 交给 provider 的结构。时间条件按业务时区转左闭右开。
 *
 * @example
 * toConditions(items, { createdAt: { from: '2026-12-14', to: '2026-12-14' } }, 'Asia/Shanghai')
 * // [{ field: 'createdAt', op: 'between', value: { from: '2026-12-14T00:00:00+08:00', to: '2026-12-15T00:00:00+08:00' } }]
 */
export function toConditions(items: readonly FilterPlanItem[], values: FilterValues, timeZone: string): Condition[] {
  const out: Condition[] = []
  for (const item of items) {
    const value = values[item.id]
    if (isBlankFilter(value)) continue
    if (item.field.kind === 'datetime') {
      const from = item.op === 'lte' ? null : isRange(value) ? value.from : value
      const to = item.op === 'gte' ? null : isRange(value) ? value.to : value
      out.push({
        field: item.id,
        op: item.op,
        value: {
          from: typeof from === 'string' && from !== '' ? startOfDay(from, timeZone) : null,
          to: typeof to === 'string' && to !== '' ? nextDay(to, timeZone) : null,
        },
      })
      continue
    }
    out.push({ field: item.id, op: item.op, value: Array.isArray(value) ? [...(value as unknown[])] : value })
  }
  return out
}

/**
 * 地址栏排序参数 → 排序；只接受可排序的列，重复与非法项丢弃。
 *
 * @example
 * decodeSort(columns, 'price.desc') // [{ field: 'price', dir: 'desc' }]
 */
export function decodeSort(columns: readonly CompiledColumn[], raw: unknown): SortSpec[] {
  if (typeof raw !== 'string' || raw === '') return []
  const sortable = new Set(columns.filter((c) => c.sortable).map((c) => c.id))
  const out: SortSpec[] = []
  for (const part of raw.split(',')) {
    const [field = '', dir = ''] = part.split('.')
    if (!sortable.has(field) || (dir !== 'asc' && dir !== 'desc') || out.some((s) => s.field === field)) continue
    out.push({ field, dir })
  }
  return out
}

export function encodeSort(sort: readonly SortSpec[]): string | undefined {
  return sort.length === 0 ? undefined : sort.map((s) => `${s.field}.${s.dir}`).join(',')
}

/** 末尾补上主键升序，保证分页稳定（「创建时间倒序，再按稳定 ID 排序」）。 */
export function stableSort(sort: readonly SortSpec[], identity: string): SortSpec[] {
  return sort.some((s) => s.field === identity) ? [...sort] : [...sort, { field: identity, dir: 'asc' }]
}
