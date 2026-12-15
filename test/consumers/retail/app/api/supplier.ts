import type { DataProvider } from '@lh199.123/vue-schema-admin/pages'

interface Supplier {
  code: string
  name: string
  city: string
  contracted: boolean
}

/** 演示用：总数未知的接口，列表降级为上一页 / 下一页。 */
export default {
  async list({ page, pageSize }, { signal }) {
    const res = await fetch(`${import.meta.env.BASE_URL}mock/suppliers.json`, { signal })
    if (!res.ok) throw new Error(`供应商接口返回 ${res.status}`)
    const all = (await res.json()) as Supplier[]
    return { rows: all.slice((page - 1) * pageSize, page * pageSize), total: null }
  },
} satisfies DataProvider<Supplier>
