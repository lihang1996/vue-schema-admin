import { describe, expect, it } from 'vitest'
import { compileModel } from '../../core/compile'
import { defineResource } from '../../core/define'
import { formatDiagnostic } from '../../core/diagnostic'
import type { Diagnostic } from '../../core/types'
import { product, supplier } from '../fixtures/product'

const FILE = 'model/product/model.ts'
const keys = ['product', 'supplier']

function errors(value: unknown, providerKeys = keys): Diagnostic[] {
  const result = compileModel([{ file: FILE, value }], providerKeys)
  if (result.ok) throw new Error('期望编译失败')
  return [...result.diagnostics]
}

describe('compileModel', () => {
  it('编译合法模型：列序、对齐、宽度与菜单默认值', () => {
    const result = compileModel([{ file: FILE, value: product }], keys)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [resource] = result.model.resources
    expect(resource?.scenes.list.map((c) => c.id)).toEqual(['id', 'name', 'price', 'stock', 'status', 'featured', 'updatedAt'])
    expect(resource?.scenes.list.find((c) => c.id === 'price')?.align).toBe('right')
    expect(resource?.scenes.list.find((c) => c.id === 'name')?.align).toBe('left')
    expect(resource?.scenes.list.find((c) => c.id === 'name')?.width).toBe(260)
    expect(resource?.scenes.list.find((c) => c.id === 'stock')?.width).toBeNull()
    expect(resource?.menu).toEqual({ path: '/products', label: '商品', icon: 'box', order: 10, parent: null, ability: null })
  })

  it('结果与文件顺序无关：按 order 再按 id 排序', () => {
    const a = compileModel([{ file: 'model/supplier/model.ts', value: supplier }, { file: FILE, value: product }], keys)
    const b = compileModel([{ file: FILE, value: product }, { file: 'model/supplier/model.ts', value: supplier }], keys)
    expect(a).toEqual(b)
    expect(a.ok && a.model.resources.map((r) => r.id)).toEqual(['product', 'supplier'])
  })

  it('defineResource 返回同一份定义并冻结', () => {
    const def = defineResource(supplier)
    expect(def).toEqual(supplier)
    expect(Object.isFrozen(def)).toBe(true)
  })

  it('未知键报错并给出相近候选，不静默忽略', () => {
    const [d] = errors({ ...product, fields: [{ id: 'id', kind: 'id', label: '编号', lsit: { width: 1 } }] })
    expect(d).toMatchObject({ code: 'VSA_E_UNKNOWN_KEY', file: FILE, path: 'fields[0].lsit', candidates: ['list'] })
    expect(d && formatDiagnostic(d)).toContain('你是不是想写：list')
  })

  it('一次报告全部错误，不在第一个错误处停止', () => {
    const list = errors({ ...product, label: '', menu: { path: 'products' }, fields: [{ id: 'id', kind: 'idd', label: '编号' }] })
    expect(list.map((d) => d.path)).toEqual(expect.arrayContaining(['label', 'menu.path', 'fields[0].kind']))
    expect(list.find((d) => d.path === 'fields[0].kind')?.candidates).toContain('id')
  })

  it('缺少必填键', () => {
    const { provider: _omit, ...rest } = product
    expect(errors(rest)).toEqual([expect.objectContaining({ code: 'VSA_E_MISSING_KEY', path: 'provider' })])
  })

  it('money 字段缺 currency 与 scale', () => {
    const list = errors({ ...product, fields: [product.fields[0], { id: 'price', kind: 'money', label: '售价' }] })
    expect(list.map((d) => d.path).sort()).toEqual(['fields[1].currency', 'fields[1].scale'])
  })

  it('identity 必须指向 kind 为 id 的字段', () => {
    expect(errors({ ...product, identity: 'nmae' })[0]).toMatchObject({ code: 'VSA_E_IDENTITY', candidates: ['name'] })
    expect(errors({ ...product, identity: 'name' })[0]).toMatchObject({ code: 'VSA_E_IDENTITY', path: 'identity' })
  })

  it('字段 id 与枚举值重复', () => {
    const dupField = errors({ ...product, fields: [...product.fields, { id: 'name', kind: 'text', label: '别名' }] })
    expect(dupField[0]).toMatchObject({ code: 'VSA_E_DUPLICATE_ID', path: 'fields[7].id' })
    const dupOption = errors({
      ...product,
      fields: [product.fields[0], { id: 's', kind: 'enum', label: '状态', options: [{ value: 'a', label: 'A' }, { value: 'a', label: 'B' }] }],
    })
    expect(dupOption[0]).toMatchObject({ code: 'VSA_E_DUPLICATE_ID', path: 'fields[1].options[1].value' })
  })

  it('找不到数据提供器时给出候选与新建路径', () => {
    const [d] = errors({ ...product, provider: 'prodcut' })
    expect(d).toMatchObject({ code: 'VSA_E_PROVIDER_NOT_FOUND', path: 'provider', candidates: ['product'] })
    expect(d?.hint).toContain('app/api/prodcut.ts')
  })

  it('跨文件的资源 id 与菜单路径重复', () => {
    const result = compileModel(
      [
        { file: FILE, value: product },
        { file: 'model/product2/model.ts', value: { ...product } },
      ],
      keys,
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics.map((d) => [d.code, d.file])).toEqual([
      ['VSA_E_DUPLICATE_ID', 'model/product2/model.ts'],
      ['VSA_E_MENU_PATH', 'model/product2/model.ts'],
    ])
  })

  it('默认导出不是对象', () => {
    expect(errors(undefined)[0]).toMatchObject({ code: 'VSA_E_NOT_OBJECT', path: '' })
  })

  it('非法枚举色调、列宽与菜单图标', () => {
    const list = errors({
      ...product,
      menu: { path: '/products', icon: 'boxx' },
      fields: [{ id: 'id', kind: 'id', label: '编号', list: { width: 10, align: 'center' } }],
    })
    expect(list.map((d) => d.path).sort()).toEqual(['fields[0].list.align', 'fields[0].list.width', 'menu.icon'])
  })
})
