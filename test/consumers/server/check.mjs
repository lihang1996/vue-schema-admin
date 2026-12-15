// E4 纯服务端：只有 Node 与 Fastify。服务端入口加载模型，Fastify 用编译结果对外提供资源清单。
import Fastify from 'fastify'
import { loadModel } from '@lh199.123/vue-schema-admin/server'

const result = await loadModel({ root: process.cwd() })
if (!result.ok) throw new Error('模型加载失败')
const app = Fastify()
app.get('/api/v1/resources', async () => result.model.resources.map((r) => ({ id: r.id, path: r.menu.path })))
const res = await app.inject({ method: 'GET', url: '/api/v1/resources' })
await app.close()
console.log(JSON.stringify({ status: res.statusCode, body: res.json() }))
