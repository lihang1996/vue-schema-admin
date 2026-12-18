// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAdminApp } from '../../app/pages/index'
import type { DataProvider, ListQuery, ProviderContext } from '../../app/pages/provider'
import { product } from '../fixtures/product'

const rows = Array.from({ length: 20 }, (_, i) => ({
  id: `P-${1001 + i}`,
  name: `商品 ${i + 1}`,
  price: 4990 + i,
  stock: i,
  status: i % 2 ? 'inactive' : 'active',
  featured: i === 0,
  updatedAt: '2026-12-15T01:42:00Z',
}))

function setup(list: DataProvider['list']) {
  document.body.innerHTML = '<div id="app"></div>'
  window.history.replaceState({}, '', '/products')
  const admin = createAdminApp({
    config: { title: '零售后台' },
    models: { '/model/product/model.ts': { default: product } },
    providers: { '/app/api/product.ts': { default: { list } } },
  })
  admin.mount('#app')
  return admin
}

let current: ReturnType<typeof setup> | null = null
afterEach(() => {
  current?.dispose()
  current = null
  vi.restoreAllMocks()
})

describe('createAdminApp + resource-view', () => {
  it('先显示骨架，数据到达后渲染表格、菜单与分页文案', async () => {
    let resolve: (value: { rows: typeof rows; total: number }) => void = () => {}
    const list = vi.fn((_q: ListQuery, _c: ProviderContext) => new Promise<{ rows: typeof rows; total: number }>((r) => (resolve = r)))
    current = setup(list)
    await current.router?.isReady()
    await flushPromises()
    expect(document.querySelectorAll('.vsa-table__skeleton').length).toBeGreaterThan(0)
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()

    resolve({ rows, total: 43 })
    await flushPromises()
    expect(document.querySelector('.vsa-table__skeleton')).toBeNull()
    expect(document.body.textContent).toContain('商品 1')
    expect(document.body.textContent).toContain('¥49.90')
    expect(document.body.textContent).toContain('第 1–20 条，共 43 条')
    expect(document.querySelector('a[aria-label="商品"][aria-current="page"]')).not.toBeNull()
    expect(document.title).toBe('商品 · 零售后台')

    const [query, ctx] = list.mock.calls[0] ?? []
    expect(query).toEqual({ view: 'main', page: 1, pageSize: 20, filters: [], sort: [{ field: 'id', dir: 'asc' }], cursor: null })
    expect(ctx?.requestId).toMatch(/^req_/)
    expect(ctx?.signal).toBeInstanceOf(AbortSignal)
  })

  it('翻页写入地址并按新页码请求', async () => {
    const list = vi.fn(async (q: ListQuery) => ({ rows: q.page === 1 ? rows : rows.slice(0, 3), total: 23 }))
    current = setup(list)
    await current.router?.isReady()
    await flushPromises()
    const next = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('下一页'))
    next?.click()
    await flushPromises()
    expect(window.location.search).toBe('?page=2')
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 20, cursor: null }), expect.anything())
    expect(document.body.textContent).toContain('第 21–23 条，共 23 条')
    expect([...document.querySelectorAll('button')].find((b) => b.textContent?.includes('下一页'))?.disabled).toBe(true)
  })

  it('首次加载失败：显示原因、重试与请求标识；重试成功后显示数据', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const list = vi.fn().mockRejectedValueOnce(new Error('网关超时')).mockResolvedValue({ rows, total: 20 })
    current = setup(list)
    await current.router?.isReady()
    await flushPromises()
    const alert = document.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('网关超时')
    expect(alert?.textContent).toMatch(/请求标识 req_/)
    ;[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '重试')?.click()
    await flushPromises()
    expect(document.body.textContent).toContain('商品 1')
  })

  it('刷新失败：保留旧数据并标注数据时间', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const list = vi.fn().mockResolvedValueOnce({ rows, total: 20 }).mockRejectedValue(new Error('断网'))
    current = setup(list)
    await current.router?.isReady()
    await flushPromises()
    ;[...document.querySelectorAll('button')].find((b) => b.textContent?.includes('刷新'))?.click()
    await flushPromises()
    expect(document.body.textContent).toContain('商品 1')
    expect(document.querySelector('[role="status"]')?.textContent).toMatch(/刷新失败，下面是 \d{2}:\d{2}:\d{2} 的数据/)
  })

  it('空列表显示空态', async () => {
    current = setup(async () => ({ rows: [], total: 0 }))
    await current.router?.isReady()
    await flushPromises()
    expect(document.body.textContent).toContain('还没有商品')
  })

  it('定义有错时挂载诊断页，不发请求', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const list = vi.fn()
    document.body.innerHTML = '<div id="app"></div>'
    current = createAdminApp({
      models: { '/model/product/model.ts': { default: { ...product, provider: 'prodcut' } } },
      providers: { '/app/api/product.ts': { default: { list } } },
    }).mount('#app')
    await flushPromises()
    expect(current.router).toBeNull()
    expect(current.diagnostics[0]?.code).toBe('VSA_E_PROVIDER_NOT_FOUND')
    expect(document.body.textContent).toContain('后台没有启动：发现 1 处定义错误')
    expect(document.body.textContent).toContain('你是不是想写：product')
    expect(list).not.toHaveBeenCalled()
  })

  it('找不到挂载点时报错并写明选择器', () => {
    const admin = createAdminApp({ models: {}, providers: {} })
    expect(() => admin.mount('#missing')).toThrow('找不到挂载点 "#missing"')
  })
})
