import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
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

describe('自定义页面（Node 侧只看文件名）', () => {
  it('page 指向 app/pages/ 下不存在的 .vue 时报告并给出候选；子目录组件不算页面', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'vsa-pages-'))
    try {
      const write = (file: string, text: string) => {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
        writeFileSync(path.join(root, file), text)
      }
      write('app/api/stock.ts', 'export default { async list() { return { rows: [], total: 0 } } }')
      write('app/pages/stock-board.vue', '<template><div /></template>')
      write('app/pages/parts/chart.vue', '<template><div /></template>')
      write('model/stock/model.ts', "export default { id: 'stock', label: '库存', identity: 'id', provider: 'stock', page: 'stock-bord', menu: { path: '/stock' }, fields: [{ id: 'id', kind: 'id', label: '编号' }] }")
      const result = await loadModel({ root })
      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.diagnostics).toMatchObject([{ code: 'VSA_E_PAGE_NOT_FOUND', file: 'model/stock/model.ts', path: 'page', candidates: ['stock-board'] }])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('checkProject（Vite 模块执行器加载）', () => {
  it('与 Node 原生加载结果一致', async () => {
    expect(await checkProject(fixture('app'))).toEqual(await loadModel({ root: fixture('app') }))
    expect(await checkProject(fixture('broken'))).toEqual(await loadModel({ root: fixture('broken') }))
  }, 20_000)

  it('检查后不改动 NODE_ENV（否则随后的 vsa build 会产出开发版）', async () => {
    const saved = process.env['NODE_ENV']
    delete process.env['NODE_ENV']
    try {
      await checkProject(fixture('app'))
      expect(process.env['NODE_ENV']).toBeUndefined()
    } finally {
      process.env['NODE_ENV'] = saved
    }
  }, 20_000)
})
