import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import defaults from '../../config/config.default'
import { createViteConfig, renderHtml } from '../../build/config'

const template = readFileSync(new URL('../../app/view/entry.tpl', import.meta.url), 'utf8')

describe('renderHtml', () => {
  it('填入标题、语言与图标，并转义', () => {
    const html = renderHtml({ template, favicon: 'data:image/svg+xml,x', config: { ...defaults, title: '<零售>&"后台"' } })
    expect(html).toContain('<title>&lt;零售&gt;&amp;&quot;后台&quot;</title>')
    expect(html).toContain('<html lang="zh-CN">')
    expect(html).toContain('<script type="module" src="/app/main.ts"></script>')
    expect(html).not.toMatch(/\{\{/)
  })

  it('未知占位符直接报错', () => {
    expect(() => renderHtml({ template: '{{nope}}', favicon: '', config: defaults })).toThrow(/未知占位符 \{\{nope\}\}/)
  })
})

describe('createViteConfig', () => {
  it('base 来自配置；不读取业务目录下的 vite 配置', () => {
    const config = createViteConfig({ root: '/app', config: { ...defaults, base: '/admin/' }, html: () => '' })
    expect(config).toMatchObject({ base: '/admin/', configFile: false, root: '/app' })
    expect(config.build?.outDir).toBe('/app/dist')
  })
})
