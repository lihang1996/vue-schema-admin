import { describe, expect, it } from 'vitest'
import { collectModels, collectProviders, providerKeyOf } from '../../core/entries'
import { prepareApp } from '../../core/prepare'
import { product } from '../fixtures/product'

const provider = { default: { list: async () => ({ rows: [], total: 0 }) } }

describe('collectModels / collectProviders', () => {
  it('收集默认导出，glob 键与相对路径等价', () => {
    const entries = collectModels({ '/model/product/model.ts': { default: product }, 'model/a/model.ts': {} })
    expect(entries.map((e) => e.file)).toEqual(['model/product/model.ts', 'model/a/model.ts'])
    expect(entries[1]?.value).toBeUndefined()
  })

  it('不在约定位置的模型文件在编译时产生诊断', () => {
    const result = prepareApp({ config: undefined, models: { '/model/product.ts': { default: product } }, providerKeys: ['product'] })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0]).toMatchObject({ code: 'VSA_E_MODEL_FILE', file: 'model/product.ts' })
  })

  it('provider 键取自文件名；缺 list 方法时报错', () => {
    expect(providerKeyOf('/app/api/product.ts')).toBe('product')
    expect(providerKeyOf('app/api/nested/x.ts')).toBeNull()
    const { providers, diagnostics } = collectProviders({ '/app/api/product.ts': provider, '/app/api/bad.ts': { default: {} } })
    expect([...providers.keys()]).toEqual(['product'])
    expect(diagnostics[0]).toMatchObject({ code: 'VSA_E_PROVIDER_INVALID', file: 'app/api/bad.ts', path: 'list' })
  })
})

describe('prepareApp', () => {
  it('配置、模型、provider 的错误汇总在同一份报告里', () => {
    const result = prepareApp({ config: { titel: 'x' }, models: { '/model/product/model.ts': { default: { ...product, provider: 'nope' } } }, providerKeys: ['product'] })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics.map((d) => d.code)).toEqual(['VSA_E_CONFIG', 'VSA_E_PROVIDER_NOT_FOUND'])
    expect(result.config.title).toBe('管理后台')
  })

  it('没有任何模型时明确报错', () => {
    const result = prepareApp({ config: undefined, models: {}, providerKeys: [] })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0]?.message).toBe('没有找到任何资源模型')
  })
})
