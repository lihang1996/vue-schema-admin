import { describe, expect, it } from 'vitest'
import { checkValue, compilePattern } from '../../core/rules'
import { parseMinorUnits } from '../../core/format'
import { validateForm } from '../../index'
import { buildScenes } from '../../core/scene'
import { defineProject, defineResource, defineView } from '../../core/define'
import type { FieldDef } from '../../core/types'
import { catalog, east, stockView } from '../fixtures/catalog'

const price: FieldDef = { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2, rules: { min: 0, max: 100000 } }
const code: FieldDef = { id: 'code', kind: 'text', label: '编码', rules: { minLength: 2, maxLength: 4, pattern: '[A-Z]+', patternMessage: '编码只能是大写字母' } }

describe('8 类规则', () => {
  it('必填：空字符串与 null 算空，0 与 false 不算', () => {
    expect(checkValue(price, '', { required: true })?.code).toBe('required')
    expect(checkValue(price, null, { required: true })?.code).toBe('required')
    expect(checkValue(price, 0, { required: true })).toBeNull()
    expect(checkValue({ id: 'b', kind: 'boolean', label: '推荐' }, false, { required: true })).toBeNull()
    expect(checkValue(price, undefined, { required: false })).toBeNull()
  })

  it('类型：金额与整数必须是安全整数，时间必须带时区', () => {
    expect(checkValue(price, 49.9, { required: false })?.code).toBe('type')
    expect(checkValue(price, '4990', { required: false })?.code).toBe('type')
    const at: FieldDef = { id: 't', kind: 'datetime', label: '时间' }
    expect(checkValue(at, '2026-01-01T08:00:00', { required: false })?.code).toBe('type')
    expect(checkValue(at, '2026-01-01T08:00:00+08:00', { required: false })).toBeNull()
  })

  it('最小、最大：金额按主单位提示', () => {
    expect(checkValue(price, -1, { required: false })).toEqual({ code: 'min', message: '售价不能小于 ¥0.00' })
    expect(checkValue(price, 100001, { required: false })).toEqual({ code: 'max', message: '售价不能大于 ¥1,000.00' })
  })

  it('最短、最长按字符计（中文与表情各算一个），格式整体匹配', () => {
    expect(checkValue(code, 'A', { required: false })?.code).toBe('minLength')
    expect(checkValue(code, 'ABCDE', { required: false })?.code).toBe('maxLength')
    expect(checkValue(code, 'AB1', { required: false })).toEqual({ code: 'pattern', message: '编码只能是大写字母' })
    expect(checkValue({ id: 'n', kind: 'text', label: '名', rules: { maxLength: 2 } }, '中文', { required: false })).toBeNull()
    expect(compilePattern('[A-Z]+')?.test('xAB')).toBe(false)
    expect(compilePattern('(')).toBeNull()
  })

  it('枚举成员', () => {
    const status = catalog.fields[4]
    expect(checkValue(status, 'gone', { required: false })?.code).toBe('oneOf')
    expect(checkValue(status, 'active', { required: false })).toBeNull()
  })

  it('validateForm 校验全部可编辑字段，跳过只读字段，不在第一个错误处停止', () => {
    const plan = buildScenes(catalog).edit
    const errors = validateForm(plan, { id: 'x', name: '', price: -5, stock: 1.5 })
    expect(Object.keys(errors)).toEqual(['name', 'price', 'stock'])
    expect(errors['price']?.code).toBe('min')
  })
})

describe('金额输入', () => {
  it('字符串运算转换为最小单位，超精度报错而不截断', () => {
    expect(parseMinorUnits('49.90', 2)).toEqual({ ok: true, value: 4990 })
    expect(parseMinorUnits(' 1,234.5 ', 2)).toEqual({ ok: true, value: 123450 })
    expect(parseMinorUnits('0.1', 2)).toEqual({ ok: true, value: 10 })
    expect(parseMinorUnits('-0', 2)).toEqual({ ok: true, value: 0 })
    expect(parseMinorUnits('49.905', 2)).toEqual({ ok: false, reason: 'precision' })
    expect(parseMinorUnits('12,34', 2)).toEqual({ ok: false, reason: 'format' })
    expect(parseMinorUnits('99999999999999999', 2)).toEqual({ ok: false, reason: 'range' })
    expect(parseMinorUnits('100', 0)).toEqual({ ok: true, value: 100 })
  })
})

describe('定义函数', () => {
  it('浅冻结：运行时不能意外修改定义', () => {
    for (const def of [defineResource(catalog), defineView(stockView), defineProject(east)]) {
      expect(Object.isFrozen(def)).toBe(true)
      expect(() => Object.assign(def, { label: 'x' })).toThrow(TypeError)
    }
  })
})
