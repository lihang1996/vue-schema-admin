import { describe, expect, it } from 'vitest'
import { formatCell, formatMinorUnits } from '../../core/format'
import { product } from '../fixtures/product'

const ctx = { locale: 'zh-CN', timeZone: 'Asia/Shanghai' }
const field = (id: string) => {
  const found = product.fields.find((f) => f.id === id)
  if (!found) throw new Error(id)
  return found
}

describe('formatMinorUnits', () => {
  it.each([
    [4990, '¥49.90'],
    [5, '¥0.05'],
    [0, '¥0.00'],
    [-123456, '-¥1,234.56'],
    ['900719925474099312', '¥9,007,199,254,740,993.12'],
    ['007', '¥0.07'],
  ])('%s → %s', (value, text) => {
    expect(formatMinorUnits(value, 'CNY', 2)).toBe(text)
  })

  it('拒绝小数、非安全整数与非数字', () => {
    expect(formatMinorUnits(49.9, 'CNY', 2)).toBeNull()
    expect(formatMinorUnits(2 ** 60, 'CNY', 2)).toBeNull()
    expect(formatMinorUnits('12a', 'CNY', 2)).toBeNull()
  })

  it('未知币种用代码作前缀；scale 为 0 时无小数', () => {
    expect(formatMinorUnits(1500, 'KRW', 0)).toBe('KRW 1,500')
  })
})

describe('formatCell', () => {
  it('空值显示 emptyText，否则“未填写”', () => {
    expect(formatCell(field('name'), null, ctx)).toMatchObject({ text: '未填写', empty: true })
    expect(formatCell({ id: 'c', kind: 'text', label: '分类', emptyText: '未分类' }, '', ctx)).toMatchObject({ text: '未分类', empty: true })
  })

  it('枚举：已知值带色调；已下线的值原样显示为中性', () => {
    expect(formatCell(field('status'), 'active', ctx)).toMatchObject({ text: '启用', tone: 'success' })
    expect(formatCell(field('status'), 'inactive', ctx)).toMatchObject({ text: '已停用', tone: 'neutral' })
    expect(formatCell(field('status'), 'archived', ctx)).toMatchObject({ text: 'archived', tone: 'neutral', invalid: false })
  })

  it('协议异常的值标为 invalid，而不是当成空值', () => {
    expect(formatCell(field('price'), 49.9, ctx)).toMatchObject({ text: '无效金额', invalid: true })
    expect(formatCell(field('stock'), '12', ctx)).toMatchObject({ invalid: true })
    expect(formatCell(field('updatedAt'), 'yesterday', ctx)).toMatchObject({ text: '无效时间', invalid: true })
    expect(formatCell(field('featured'), 'yes', ctx)).toMatchObject({ invalid: true })
  })

  it('主键保留前导零', () => {
    expect(formatCell(field('id'), '000123', ctx).text).toBe('000123')
  })

  it('时间按配置的时区显示', () => {
    expect(formatCell(field('updatedAt'), '2026-12-15T01:42:00Z', ctx).text).toBe('2026/12/15 09:42')
    expect(formatCell(field('updatedAt'), '2026-12-15T01:42:00Z', { locale: 'zh-CN', timeZone: 'UTC' }).text).toBe('2026/12/15 01:42')
  })

  it('整数千分位与布尔文案', () => {
    expect(formatCell(field('stock'), 12345, ctx).text).toBe('12,345')
    expect(formatCell(field('featured'), true, ctx).text).toBe('推荐')
  })
})
