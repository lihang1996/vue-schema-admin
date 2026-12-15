import type { DataProvider } from '@lh199.123/vue-schema-admin/pages'

interface Supplier {
  code: string
  name: string
  province: string | null
  city: string | null
  contracted: boolean
}

const CITIES: Record<string, { value: string; label: string }[]> = {
  zj: [
    { value: '杭州', label: '杭州' },
    { value: '宁波', label: '宁波' },
    { value: '温州', label: '温州' },
  ],
  js: [
    { value: '苏州', label: '苏州' },
    { value: '南京', label: '南京' },
    { value: '无锡', label: '无锡' },
  ],
  sh: [{ value: '上海', label: '上海' }],
}
const PROVINCE: Record<string, string> = Object.fromEntries(Object.entries(CITIES).flatMap(([p, cities]) => cities.map((c) => [c.value, p])))

let table: Supplier[] | null = null
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 演示用：只有游标、没有总数的接口，列表降级为上一页 / 下一页。
 * 城市候选按省份远程加载（延迟随机，演示连续切换时只显示最后一次的结果）。
 */
export default {
  async list({ pageSize, cursor, filters }, ctx) {
    if (!table) {
      const all = await ctx.request<Omit<Supplier, 'province'>[]>({ url: 'mock/suppliers.json', signal: ctx.signal })
      table = all.map((s) => ({ ...s, province: PROVINCE[s.city ?? ''] ?? null }))
    }
    await wait(200)
    let rows = table
    for (const c of filters) rows = rows.filter((r) => (c.op === 'contains' ? r.name.includes(String(c.value)) : r[c.field as keyof Supplier] === c.value))
    const start = cursor === null ? 0 : Number(cursor)
    const end = start + pageSize
    return { rows: rows.slice(start, end), total: null, next: end < rows.length ? String(end) : null }
  },
  async getOne(code) {
    await wait(150)
    const record = table?.find((s) => s.code === code)
    if (!record) throw Object.assign(new Error(`供应商 ${code} 不存在`), { status: 404 })
    return { record: { ...record } }
  },
  async update(code, patch) {
    await wait(300)
    const record = table?.find((s) => s.code === code)
    if (record) Object.assign(record, patch)
  },
  options: {
    async city(deps) {
      await wait(200 + Math.random() * 600)
      return CITIES[String(deps['province'])] ?? []
    },
  },
} satisfies DataProvider<Supplier>
