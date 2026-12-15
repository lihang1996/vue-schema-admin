import type { DataProvider } from '@lh199.123/vue-schema-admin/pages'

interface Product {
  id: string
  name: string
  category: string | null
  price: number
  stock: number
  status: string
  updatedAt: string
}

/** 演示用：从静态 JSON 读取，在前端分页。真实项目在这里调用后端接口。 */
export default {
  async list({ page, pageSize }, { signal, requestId }) {
    const res = await fetch(`${import.meta.env.BASE_URL}mock/products.json`, { signal, headers: { 'x-request-id': requestId } })
    if (!res.ok) throw new Error(`商品接口返回 ${res.status}`)
    const all = (await res.json()) as Product[]
    return { rows: all.slice((page - 1) * pageSize, page * pageSize), total: all.length }
  },
} satisfies DataProvider<Product>
