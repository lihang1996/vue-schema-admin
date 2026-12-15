import type { FieldDef, Tone } from './types'

export interface FormattedCell {
  readonly text: string
  /** 空值：显示 emptyText，界面用次要文字色。 */
  readonly empty: boolean
  /** 值不符合字段类型（协议异常）：界面用危险色提示，不当作空值。 */
  readonly invalid: boolean
  readonly tone: Tone | null
}

export interface FormatContext {
  readonly locale: string
  readonly timeZone: string
}

const CURRENCY_SYMBOL: Readonly<Record<string, string>> = { CNY: '¥', USD: '$', EUR: '€', JPY: '¥', GBP: '£', HKD: 'HK$' }
const INTEGER_TEXT = /^-?\d+$/

function cell(text: string, extra: Partial<Omit<FormattedCell, 'text'>> = {}): FormattedCell {
  return { text, empty: extra.empty ?? false, invalid: extra.invalid ?? false, tone: extra.tone ?? null }
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * 把最小单位整数格式化为金额文本，全程使用字符串运算，不经过浮点。
 *
 * @example
 * formatMinorUnits(4990, 'CNY', 2) // '¥49.90'
 * formatMinorUnits('-123456', 'CNY', 2) // '-¥1,234.56'
 */
export function formatMinorUnits(value: number | string, currency: string, scale: number): string | null {
  const raw = typeof value === 'number' ? (Number.isSafeInteger(value) ? String(value) : null) : value
  if (raw === null || !INTEGER_TEXT.test(raw)) return null
  const negative = raw.startsWith('-')
  const digits = (negative ? raw.slice(1) : raw).replace(/^0+(?=\d)/, '').padStart(scale + 1, '0')
  const whole = digits.slice(0, digits.length - scale)
  const fraction = scale > 0 ? `.${digits.slice(digits.length - scale)}` : ''
  const symbol = CURRENCY_SYMBOL[currency] ?? `${currency} `
  return `${negative ? '-' : ''}${symbol}${groupThousands(whole)}${fraction}`
}

/** 按字段类型把接口值格式化为列表单元格。格式化文本只用于展示，不得回传为编辑值。 */
export function formatCell(field: FieldDef, value: unknown, ctx: FormatContext): FormattedCell {
  if (value === null || value === undefined || value === '') {
    return cell(field.emptyText ?? '未填写', { empty: true })
  }
  switch (field.kind) {
    case 'id':
    case 'text':
      return typeof value === 'string' ? cell(value) : cell(String(value), { invalid: true, tone: 'danger' })
    case 'integer':
      return typeof value === 'number' && Number.isSafeInteger(value)
        ? cell(new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 0 }).format(value))
        : cell('无效整数', { invalid: true, tone: 'danger' })
    case 'money': {
      const text = typeof value === 'number' || typeof value === 'string' ? formatMinorUnits(value, field.currency, field.scale) : null
      return text === null ? cell('无效金额', { invalid: true, tone: 'danger' }) : cell(text)
    }
    case 'enum': {
      if (Array.isArray(value)) {
        if (value.length === 0) return cell(field.emptyText ?? '未填写', { empty: true })
        return cell(value.map((item) => field.options.find((option) => option.value === item)?.label ?? String(item)).join('、'))
      }
      const option = field.options.find((item) => item.value === value)
      // 已下线的枚举值在旧记录中仍可读：显示原始值，色调为中性。
      return option ? cell(option.label, { tone: option.tone ?? 'neutral' }) : cell(String(value), { tone: 'neutral' })
    }
    case 'boolean':
      if (value === true) return cell(field.trueText ?? '是')
      if (value === false) return cell(field.falseText ?? '否')
      return cell('无效布尔值', { invalid: true, tone: 'danger' })
    case 'datetime': {
      const time = typeof value === 'string' ? Date.parse(value) : Number.NaN
      if (Number.isNaN(time)) return cell('无效时间', { invalid: true, tone: 'danger' })
      const text = new Intl.DateTimeFormat(ctx.locale, {
        timeZone: ctx.timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(time)
      return cell(text)
    }
  }
}

export type ParsedMinorUnits = { readonly ok: true; readonly value: number } | { readonly ok: false; readonly reason: 'format' | 'precision' | 'range' }

/**
 * 把用户输入的金额文本转成最小单位整数，全程字符串运算。超过精度时报错，不截断（technical-design §8.2）。
 *
 * @example
 * parseMinorUnits('49.90', 2) // { ok: true, value: 4990 }
 * parseMinorUnits('1,234.5', 2) // { ok: true, value: 123450 }
 * parseMinorUnits('49.905', 2) // { ok: false, reason: 'precision' }
 */
export function parseMinorUnits(text: string, scale: number): ParsedMinorUnits {
  const match = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(text.trim())
  if (!match) return { ok: false, reason: 'format' }
  const [, sign = '', whole = '', fraction = ''] = match
  if (fraction.length > scale) return { ok: false, reason: 'precision' }
  const digits = `${whole.replace(/,/g, '')}${fraction.padEnd(scale, '0')}`.replace(/^0+(?=\d)/, '')
  const value = Number(`${sign}${digits}`)
  if (!Number.isSafeInteger(value)) return { ok: false, reason: 'range' }
  return { ok: true, value: Object.is(value, -0) ? 0 : value }
}

/**
 * 最小单位整数 → 输入框文本（无币种符号、无千分位），字符串运算。
 *
 * @example
 * minorToText(4990, 2) // '49.90'
 * minorToText(-5, 2) // '-0.05'
 */
export function minorToText(value: number, scale: number): string {
  if (!Number.isSafeInteger(value)) return ''
  const negative = value < 0
  const digits = String(Math.abs(value)).padStart(scale + 1, '0')
  const whole = digits.slice(0, digits.length - scale)
  const fraction = scale > 0 ? `.${digits.slice(digits.length - scale)}` : ''
  return `${negative ? '-' : ''}${whole}${fraction}`
}

/** 币种符号；未知币种返回代码本身。 */
export function currencySymbol(currency: string): string {
  return CURRENCY_SYMBOL[currency] ?? currency
}
