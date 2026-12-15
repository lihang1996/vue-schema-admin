// E4 纯服务端（P04）：只有 Node 与 Fastify。七类 loader 装配业务目录，真实监听、请求、关闭。
import Fastify from 'fastify'
import { createAdminServer } from '@lh199.123/vue-schema-admin/server'

const missing = (name) => {
  try {
    import.meta.resolve(name)
    return false
  } catch {
    return true
  }
}

const server = await createAdminServer({ fastify: Fastify, env: 'prod' })
const address = await server.listen()
const auth = { authorization: 'Bearer e4', 'content-type': 'application/json' }
const unauthorized = await fetch(`${address}/api/v1/products`)
const list = await fetch(`${address}/api/v1/products`, { headers: auth })
const created = await fetch(`${address}/api/v1/products`, { method: 'POST', headers: auth, body: JSON.stringify({ price: 600 }) })
const rejected = await fetch(`${address}/api/v1/products`, { method: 'POST', headers: auth, body: JSON.stringify({ price: 1, stock: 9 }) })
const rejectedBody = await rejected.json()
await server.close()
let closed = false
await fetch(`${address}/api/v1/products`).catch(() => (closed = true))

const result = {
  resources: server.app.model?.resources.map((r) => r.id),
  routes: server.routes.map((r) => `${r.method} ${r.url}`),
  unauthorized: unauthorized.status,
  list: list.status,
  created: created.status,
  rejected: { status: rejected.status, fields: rejectedBody.fields, hasRequestId: typeof rejectedBody.requestId === 'string' },
  closed,
  noBrowser: typeof globalThis.document === 'undefined' && missing('vue') && missing('vite') && missing('element-plus'),
}
console.log(JSON.stringify(result))
const ok =
  result.unauthorized === 401 && result.list === 200 && result.created === 201 && result.rejected.status === 400 &&
  result.rejected.fields?.[0]?.path === 'stock' && result.rejected.hasRequestId && result.closed && result.noBrowser && result.resources?.[0] === 'product'
if (!ok) process.exit(1)
