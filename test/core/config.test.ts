import { describe, expect, it } from 'vitest'
import defaults from '../../config/config.default'
import { ConfigError, defineConfig, resolveConfig, resolveConfigDiagnostic } from '../../core/config'

describe('resolveConfig', () => {
  it('不传配置时使用框架默认值', () => {
    expect(resolveConfig(defaults, undefined)).toEqual(defaults)
  })

  it('合并业务配置', () => {
    const config = resolveConfig(defaults, defineConfig({ title: '零售后台', base: '/admin/', pageSize: 50 }))
    expect(config).toMatchObject({ title: '零售后台', base: '/admin/', pageSize: 50, locale: 'zh-CN' })
  })

  it('未知键报错并提示正确写法', () => {
    expect(() => resolveConfig(defaults, { pagesize: 50 })).toThrow(/未知配置键 "pagesize"，你是不是想写 pageSize/)
  })

  it.each([
    [{ base: 'admin' }, /base 必须以 \/ 开头并以 \/ 结尾/],
    [{ base: '/admin' }, /base/],
    [{ pageSize: 30 }, /pageSize 只能是 20、50 或 100/],
    [{ homePath: 'products' }, /homePath/],
    [{ title: '' }, /title 必须是非空字符串/],
    [[], /必须是对象/],
  ])('拒绝非法值 %j', (input, message) => {
    expect(() => resolveConfig(defaults, input)).toThrow(ConfigError)
    expect(() => resolveConfig(defaults, input)).toThrow(message)
  })

  it('诊断版返回与模型错误同格式的诊断', () => {
    const result = resolveConfigDiagnostic(defaults, { titel: 'x' })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostic).toMatchObject({ code: 'VSA_E_CONFIG', file: 'config/config.default.ts' })
  })

  it('project 默认 null，只接受项目名', () => {
    expect(defaults.project).toBeNull()
    expect(resolveConfig(defaults, { project: 'east' }).project).toBe('east')
    expect(() => resolveConfig(defaults, { project: 'East China' })).toThrow(ConfigError)
  })
})
