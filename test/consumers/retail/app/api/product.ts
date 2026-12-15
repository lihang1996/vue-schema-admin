import { RequestError, type DataProvider, type ProviderContext } from '@lh199.123/vue-schema-admin/pages'

interface Product {
  id: string
  name: string
  category: string | null
  price: number
  stock: number
  status: string
  featured: boolean
  updatedAt: string
}

/**
 * 演示用：首次读取静态 JSON 后放在内存里，模拟一个带版本号的后端。
 * 华南只看一半数据以示区别。真实项目在这里调用后端接口，数据范围、权限与版本由服务端落实。
 * 在地址栏加 ?fail=write 可以模拟保存超时（结果未知），?fail=refresh 模拟列表刷新失败。
 */
let table: Product[] | null = null
const versions = new Map<string, number>()
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const fail = () => new URLSearchParams(window.location.search).get('fail')

async function rows({ request, signal }: ProviderContext): Promise<Product[]> {
  if (!table) {
    const all = await request<Omit<Product, 'featured'>[]>({ url: 'mock/products.json', signal })
    table = all.map((p, i) => ({ ...p, featured: i % 3 === 0 }))
  }
  return table
}

function scoped(all: Product[], workspace: string | null): Product[] {
  return workspace === 'south' ? all.filter((_, i) => i % 2 === 1) : all
}

function find(id: string): Product {
  const found = table?.find((p) => p.id === id)
  if (!found) throw Object.assign(new Error(`商品 ${id} 不存在或已被删除`), { status: 404 })
  return found
}

export default {
  async list({ page, pageSize, filters, sort }, ctx) {
    await wait(250)
    if (sessionStorage.getItem('demo.failNextList')) {
      sessionStorage.removeItem('demo.failNextList')
      throw new RequestError({ kind: 'server', status: 503, requestId: ctx.requestId })
    }
    let result = scoped(await rows(ctx), ctx.workspace)
    for (const c of filters) {
      result = result.filter((row) => {
        const value = row[c.field as keyof Product]
        if (c.op === 'contains') return String(value ?? '').includes(String(c.value))
        if (c.op === 'eq') return value === c.value
        if (c.op === 'in') return (c.value as string[]).includes(String(value))
        if (c.op === 'between') {
          // 数字区间两端都包含；日期区间是 [from, to) 的半开区间。缺的一端为 null。
          const { from, to } = c.value as { from: number | null; to: number | null }
          const v = value as number
          const upper = to === null || (typeof to === 'number' ? v <= to : (value as string) < (to as string))
          return (from === null || v >= from) && upper
        }
        return true
      })
    }
    result = [...result].sort((a, b) => {
      for (const s of sort) {
        const x = a[s.field as keyof Product] as string | number
        const y = b[s.field as keyof Product] as string | number
        if (x !== y) return (x < y ? -1 : 1) * (s.dir === 'asc' ? 1 : -1)
      }
      return 0
    })
    return { rows: result.slice((page - 1) * pageSize, page * pageSize), total: result.length }
  },
  async getOne(id, ctx) {
    await rows(ctx)
    await wait(200)
    return { record: { ...find(id) }, version: String(versions.get(id) ?? 1) }
  },
  async create(values, ctx) {
    const all = await rows(ctx)
    await wait(400)
    const id = `P-${1001 + all.length}`
    all.unshift({ category: null, status: 'active', featured: false, stock: 0, ...(values as Partial<Product>), id, updatedAt: new Date().toISOString() } as Product)
    return { id }
  },
  async update(id, patch, ctx) {
    await rows(ctx)
    await wait(400)
    const current = String(versions.get(id) ?? 1)
    if (ctx.version !== null && ctx.version !== current) throw Object.assign(new Error('版本冲突'), { status: 409 })
    Object.assign(find(id), patch, { updatedAt: new Date().toISOString() })
    versions.set(id, Number(current) + 1)
    if (fail() === 'write') throw new RequestError({ kind: 'unknown-result', requestId: ctx.requestId, operation: ctx.operation })
    if (fail() === 'refresh') sessionStorage.setItem('demo.failNextList', '1')
  },
  async remove(id, ctx) {
    const all = await rows(ctx)
    await wait(300)
    find(id)
    all.splice(all.findIndex((p) => p.id === id), 1)
  },
  actions: {
    async deactivate(id, ctx) {
      await rows(ctx)
      await wait(150 + Math.random() * 300)
      const product = find(id)
      if (product.stock > 100) throw Object.assign(new Error('库存超过 100，需先完成调拨'), { status: 422 })
      product.status = 'inactive'
    },
  },
} satisfies DataProvider<Product>
