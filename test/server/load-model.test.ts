import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { checkProject } from '../../build/check'
import { loadModel } from '../../server/index'

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url))

describe('loadModel（Node 原生加载）', () => {
  it('读取配置、模型与 provider 键并编译', async () => {
    const result = await loadModel({ root: fixture('app') })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.config).toMatchObject({ title: '零售后台', base: '/admin/' })
    expect(result.model.resources.map((r) => r.id)).toEqual(['product'])
  })

  it('错误指出文件与字段路径', async () => {
    const result = await loadModel({ root: fixture('broken') })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics.map((d) => `${d.file} › ${d.path}`)).toEqual([
      'model/product/model.ts › fields[0].lsit',
      'model/product/model.ts › provider',
    ])
  })

  it('文件无法加载时转成诊断而不是抛出', async () => {
    const result = await loadModel({ root: fixture('app'), importModule: async () => { throw new SyntaxError('Unexpected token') } })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0]?.message).toContain('文件无法加载：Unexpected token')
  })
})

describe('checkProject（Vite 模块执行器加载）', () => {
  it('与 Node 原生加载结果一致', async () => {
    expect(await checkProject(fixture('app'))).toEqual(await loadModel({ root: fixture('app') }))
    expect(await checkProject(fixture('broken'))).toEqual(await loadModel({ root: fixture('broken') }))
  }, 20_000)
})
