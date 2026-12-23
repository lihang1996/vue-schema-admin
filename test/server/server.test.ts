/**
 * 阶段 6 服务端装配（T6.4、T6.5）：七类 loader 的顺序与失败、请求处理顺序、统一错误、资源释放。
 * 业务目录在临时目录里按用例生成，Fastify 用真实实例。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNativeImporter } from '../../model/index'
import { createAdminServer, ServerLoadError, type AdminServer, type AdminServerOptions } from '../../server/index'

const SERVER = fileURLToPath(new URL('../../server/index.ts', import.meta.url))
const roots: string[] = []
const servers: AdminServer[] = []

/** 生成业务目录。文件内容里的 $SERVER 替换为框架 server 入口的绝对路径。 */
function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'vsa-server-'))
  roots.push(root)
  for (const [file, content] of Object.entries(files)) {
    const abs = path.join(root, file)
    mkdirSync(path.dirname(abs), { recursive: true })
    writeFileSync(abs, content.replaceAll('$SERVER', SERVER))
  }
  return root
}

const importModule = (file: string) => import(/* @vite-ignore */ file)

async function start(root: string, extra: Partial<AdminServerOptions> = {}): Promise<AdminServer> {
  const server = await createAdminServer({ root, fastify: Fastify, importModule, ...extra })
  servers.push(server)
  return server
}

async function failure(root: string, extra: Partial<AdminServerOptions> = {}): Promise<ServerLoadError> {
  try {
    await start(root, extra)
  } catch (error) {
    if (error instanceof ServerLoadError) return error
    throw error
  }
  throw new Error('预期装配失败，但成功了')
}

type Inject = (opts: { method: string; url: string; payload?: unknown; headers?: Record<string, string> }) => Promise<{ statusCode: number; headers: Record<string, unknown>; json(): unknown; body: string }>
const inject = (server: AdminServer): Inject => (server.fastify as { inject: Inject }).inject.bind(server.fastify)

afterEach(async () => {
  for (const s of servers.splice(0)) await s.close()
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true })
  vi.restoreAllMocks()
})

/** 零售示例的服务端：认证中间件、服务、控制器、内联与外置规则。 */
const retail = {
  'config/config.default.ts': `export default { title: '零售后台', base: '/admin/' }`,
  'config/config.prod.ts': `export default { server: { port: 9100 }, db: { url: 'memory://prod' } }`,
  'app/middleware.ts': `export default ['auth']`,
  'app/middleware/auth.ts': `
    import { HttpError } from '$SERVER'
    export default async (ctx) => {
      ctx.app.trail.push('auth:' + ctx.url)
      if (ctx.headers.authorization !== 'Bearer ok') throw new HttpError(401, 'VSA_E_UNAUTHORIZED', '请先登录')
      ctx.state.user = 'u1'
    }`,
  'app/extend/trail.ts': `export default () => []`,
  'app/extend/db.ts': `
    export default (app) => ({ url: app.config.db?.url ?? 'memory://default', closed: false, close() { this.closed = true; app.trail.push('db closed') } })`,
  'app/service/product.ts': `
    import { Service } from '$SERVER'
    export default class ProductService extends Service {
      rows = [{ id: 'P-1', name: '燕麦', price: 1200 }]
      constructor(app) { super(app); app.trail.push('service:product sees config ' + String(app.config.title)) }
      list() { return this.rows }
      create(body) { const row = { id: 'P-' + (this.rows.length + 1), ...body }; this.rows.push(row); return row }
    }`,
  'app/controller/product.ts': `
    import { Controller, HttpError } from '$SERVER'
    export default class ProductController extends Controller {
      constructor(app) { super(app); app.trail.push('controller:product has service ' + typeof this.service.product.list) }
      list(ctx) { return { rows: this.service.product.list(), total: 1, user: ctx.state.user, page: ctx.query.page } }
      create(ctx) { ctx.status(201); return this.service.product.create(ctx.body) }
      remove(ctx) { if (ctx.params.id === 'locked') throw new HttpError(409, 'VSA_E_CONFLICT', '已启用的商品不能删除', { latest: { id: 'locked', status: 'active' } }) }
      boom() { throw new Error('数据库密码 hunter2 错误') }
      async slow(ctx) {
        ctx.onCleanup(() => ctx.app.trail.push('cleanup ' + ctx.requestId))
        await new Promise((resolve) => ctx.signal.addEventListener('abort', resolve, { once: true }))
        ctx.app.trail.push('aborted ' + String(ctx.signal.aborted))
      }
    }`,
  'app/router-schema/product-create.ts': `
    export default { body: { type: 'object', required: ['name', 'price'], properties: { name: { type: 'string', minLength: 1 }, price: { type: 'integer', minimum: 0 } } } }`,
  'app/router/product.ts': `
    export default {
      'GET /api/v1/products': { handler: 'product.list', schema: { query: { type: 'object', properties: { page: { type: 'integer', minimum: 1 } } } } },
      'POST /api/v1/products': { handler: 'product.create', schema: 'productCreate' },
      'DELETE /api/v1/products/:id': { handler: 'product.remove' },
      'GET /api/v1/boom': { handler: 'product.boom' },
      'GET /api/v1/slow': { handler: 'product.slow' },
    }`,
}

const auth = { authorization: 'Bearer ok' }

describe('K06：业务目录接好控制器、服务、校验与中间件', () => {
  it('七类 loader 按固定顺序执行：config 先于一切，service 先于 controller', async () => {
    const server = await start(project(retail), { env: 'prod' })
    const trail = server.app['trail'] as string[]
    expect(trail).toEqual(['service:product sees config 零售后台', 'controller:product has service function'])
    expect(server.app.config.server.port).toBe(9100)
    expect(server.app.configSources['server.port']).toBe('config/config.prod.ts')
    expect(server.app.configSources['title']).toBe('config/config.default.ts')
    expect(server.app.configSources['server.host']).toContain('vue-schema-admin/config/config.default.ts')
    expect((server.app['db'] as { url: string }).url).toBe('memory://prod')
    expect(server.routes.map((r) => `${r.method} ${r.url} → ${r.handler}`)).toEqual([
      'GET /api/v1/products → product.list',
      'POST /api/v1/products → product.create',
      'DELETE /api/v1/products/:id → product.remove',
      'GET /api/v1/boom → product.boom',
      'GET /api/v1/slow → product.slow',
    ])
  })

  it('显式参数优先级最高；不认识的环境名失败并列出可用环境', async () => {
    const root = project(retail)
    const server = await start(root, { env: 'prod', config: { server: { port: 0 } } })
    expect(server.app.config.server.port).toBe(0)
    expect(server.app.configSources['server.port']).toBe('显式参数')
    const error = await failure(root, { env: 'prd' })
    expect(error.diagnostics).toMatchObject([{ code: 'VSA_E_ENV_NOT_FOUND', file: 'config/config.prd.ts', candidates: ['prod'] }])
    expect(error.message).toContain('可用的环境：prod')
  })

  it('未登录先得 401，早于参数校验；错误体带 requestId，响应头带 x-request-id', async () => {
    const server = await start(project(retail))
    const res = await inject(server)({ method: 'POST', url: '/api/v1/products', payload: { bogus: true } })
    expect(res.statusCode).toBe(401)
    const body = res.json() as { code: string; requestId: string }
    expect(body).toMatchObject({ code: 'VSA_E_UNAUTHORIZED', message: '请先登录' })
    expect(body.requestId).toMatch(/^req_[0-9a-f]{32}$/)
    expect(res.headers['x-request-id']).toBe(body.requestId)
  })

  it('合法的 x-request-id 原样沿用，非法的被替换', async () => {
    const server = await start(project(retail))
    const ok = await inject(server)({ method: 'GET', url: '/api/v1/products', headers: { ...auth, 'x-request-id': 'trace-abc-123' } })
    expect(ok.headers['x-request-id']).toBe('trace-abc-123')
    const bad = await inject(server)({ method: 'GET', url: '/api/v1/products', headers: { ...auth, 'x-request-id': 'x y<script>' } })
    expect(bad.headers['x-request-id']).toMatch(/^req_/)
  })

  it('写接口拒绝未知字段，字段错误定位到字段；缺必填同样定位', async () => {
    const server = await start(project(retail))
    const res = await inject(server)({ method: 'POST', url: '/api/v1/products', headers: auth, payload: { name: '燕麦', price: 1, stock: 99 } })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toMatchObject({ code: 'VSA_E_VALIDATION', fields: [{ path: 'stock', message: '不允许的字段' }] })
    const missing = await inject(server)({ method: 'POST', url: '/api/v1/products', headers: auth, payload: { name: '' } })
    expect((missing.json() as { fields: unknown[] }).fields).toEqual(
      expect.arrayContaining([
        { path: 'price', message: '必填' },
        { path: 'name', message: '至少 1 个字符' },
      ]),
    )
    const query = await inject(server)({ method: 'GET', url: '/api/v1/products?page=0', headers: auth })
    expect(query.json()).toMatchObject({ code: 'VSA_E_VALIDATION', fields: [{ path: 'query.page', message: '不能小于 1' }] })
  })

  it('成功路径：查询参数按规则转换，201 带正文，undefined 为 204 无正文', async () => {
    const server = await start(project(retail))
    const list = await inject(server)({ method: 'GET', url: '/api/v1/products?page=2', headers: auth })
    expect(list.statusCode).toBe(200)
    expect(list.json()).toMatchObject({ total: 1, user: 'u1', page: 2 })
    const created = await inject(server)({ method: 'POST', url: '/api/v1/products', headers: auth, payload: { name: '牛奶', price: 600 } })
    expect(created.statusCode).toBe(201)
    expect(created.json()).toEqual({ id: 'P-2', name: '牛奶', price: 600 })
    const removed = await inject(server)({ method: 'DELETE', url: '/api/v1/products/P-2', headers: auth })
    expect(removed.statusCode).toBe(204)
    expect(removed.body).toBe('')
  })

  it('业务冲突带 latest；未知接口 404；5xx 不泄露细节', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const server = await start(project(retail))
    const conflict = await inject(server)({ method: 'DELETE', url: '/api/v1/products/locked', headers: auth })
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json()).toMatchObject({ code: 'VSA_E_CONFLICT', latest: { id: 'locked', status: 'active' } })
    const missing = await inject(server)({ method: 'GET', url: '/api/v1/nothing', headers: auth })
    expect(missing.statusCode).toBe(404)
    expect(missing.json()).toMatchObject({ code: 'VSA_E_NOT_FOUND' })
    const boom = await inject(server)({ method: 'GET', url: '/api/v1/boom', headers: auth })
    expect(boom.statusCode).toBe(500)
    expect(boom.body).not.toContain('hunter2')
    expect(boom.json()).toMatchObject({ code: 'VSA_E_INTERNAL', requestId: expect.stringMatching(/^req_/) })
  })

  it('真实监听：客户端断开后取消在途请求并执行清理；close 后扩展按逆序释放', async () => {
    const server = await start(project(retail), { config: { server: { port: 0 } } })
    const address = await server.listen()
    const trail = server.app['trail'] as string[]
    const abort = new AbortController()
    const pending = fetch(`${address}/api/v1/slow`, { headers: { ...auth, 'x-request-id': 'slow-request-1' }, signal: abort.signal }).catch((e: unknown) => e)
    await vi.waitFor(() => expect(trail).toContain('auth:/api/v1/slow'))
    abort.abort()
    await pending
    await vi.waitFor(() => expect(trail).toEqual(expect.arrayContaining(['aborted true', 'cleanup slow-request-1'])))
    await server.close()
    await server.close()
    expect(trail.at(-1)).toBe('db closed')
    await expect(fetch(`${address}/api/v1/products`, { headers: auth })).rejects.toThrow()
  })
})

describe('K02：工作目录、重复键、坏模块、缺可选目录', () => {
  it('只有 router 与 controller 也能启动；缺的目录都是可选的', async () => {
    const server = await start(
      project({
        'app/controller/health.ts': `export default class { ping() { return { ok: true } } }`,
        'app/router/health.ts': `export default { 'GET /health': { handler: 'health.ping' } }`,
      }),
    )
    const res = await inject(server)({ method: 'GET', url: '/health' })
    expect(res.json()).toEqual({ ok: true })
    expect(server.app.model).toBeNull()
  })

  it('不传 root 时使用 process.cwd()', async () => {
    const root = project({ 'app/controller/a.ts': `export default class { x() { return 1 } }`, 'app/router/a.ts': `export default { 'GET /x': { handler: 'a.x' } }` })
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root)
    const server = await createAdminServer({ fastify: Fastify, importModule })
    servers.push(server)
    cwd.mockRestore()
    expect(server.app.root).toBe(root)
  })

  it('目录层级转对象层级，文件名转驼峰', async () => {
    const server = await start(
      project({
        'app/controller/admin/user-role.ts': `export default class { list() { return ['admin'] } }`,
        'app/router/admin.ts': `export default { 'GET /roles': { handler: 'admin.userRole.list' } }`,
      }),
    )
    expect(await inject(server)({ method: 'GET', url: '/roles' }).then((r) => r.json())).toEqual(['admin'])
  })

  it('同名注册失败并给出两个来源', async () => {
    const error = await failure(project({ 'app/service/user-role.ts': `export default class {}`, 'app/service/user_role.ts': `export default class {}` }))
    expect(error.diagnostics).toMatchObject([{ code: 'VSA_E_DUPLICATE_NAME', file: 'app/service/user_role.ts' }])
    expect(error.diagnostics[0]?.message).toContain('app/service/user-role.ts')
  })

  it('坏模块失败并给出文件；已创建的扩展被释放', async () => {
    const root = project({
      'app/extend/trail.ts': `export default () => ({ closed: [], close() { globalThis.__vsaClosed = 'trail' } })`,
      'app/service/broken.ts': `export default class { method( { }`,
    })
    const error = await failure(root)
    expect(error.diagnostics).toMatchObject([{ code: 'VSA_E_SERVER_FILE', file: 'app/service/broken.ts' }])
    expect((globalThis as { __vsaClosed?: string }).__vsaClosed).toBe('trail')
  })

  it('缺处理器、缺规则、规则未被引用、路由重复、写接口缺 body 规则：一次全部报告', async () => {
    const error = await failure(
      project({
        'app/controller/product.ts': `export default class { list() {} update() {} }`,
        'app/router-schema/orphan.ts': `export default { body: { type: 'object' } }`,
        'app/router/a.ts': `export default {
          'GET /products': { handler: 'product.lsit' },
          'PATCH /products/:id': { handler: 'product.update', schema: 'productPatch' },
          'POST /products': { handler: 'product.update' },
        }`,
        'app/router/b.ts': `export default { 'GET /products': { handler: 'product.list' }, 'PATCH /products/:key': { handler: 'product.update', schema: { body: { type: 'object' } } } }`,
      }),
    )
    expect(error.diagnostics.map((d) => `${d.code} ${d.file} ${d.path}`)).toEqual([
      'VSA_E_HANDLER_NOT_FOUND app/router/a.ts ["GET /products"].handler',
      'VSA_E_SCHEMA_NOT_FOUND app/router/a.ts ["PATCH /products/:id"].schema',
      'VSA_E_ROUTE_INVALID app/router/a.ts ["PATCH /products/:id"].schema',
      'VSA_E_ROUTE_INVALID app/router/a.ts ["POST /products"].schema',
      'VSA_E_ROUTE_CONFLICT app/router/b.ts ["GET /products"]',
      'VSA_E_ROUTE_CONFLICT app/router/b.ts ["PATCH /products/:key"]',
      'VSA_E_SCHEMA_UNUSED app/router-schema/orphan.ts ',
    ])
    expect(error.diagnostics[0]?.candidates).toContain('product.list')
  })

  it('扩展不能覆盖框架的键；全局中间件写错名字给出候选', async () => {
    const a = await failure(project({ 'app/extend/config.ts': `export default () => ({})` }))
    expect(a.diagnostics).toMatchObject([{ code: 'VSA_E_DUPLICATE_NAME', file: 'app/extend/config.ts' }])
    const b = await failure(project({ 'app/middleware/auth.ts': `export default () => {}`, 'app/middleware.ts': `export default ['atuh']` }))
    expect(b.diagnostics).toMatchObject([{ code: 'VSA_E_MIDDLEWARE_NOT_FOUND', file: 'app/middleware.ts', path: '[0]', candidates: ['auth'] }])
  })

  it('服务构造时的循环引用在启动时报告', async () => {
    const error = await failure(
      project({
        'app/service/a.ts': `export default class { constructor(app) { this.b = app.service.b } }`,
        'app/service/b.ts': `export default class { constructor(app) { this.a = app.service.a } }`,
      }),
    )
    expect(error.diagnostics[0]?.message).toContain('a → b → a')
  })

  it('config.default.ts 只能写前端认识的键（它会被打进浏览器包）', async () => {
    const error = await failure(project({ 'config/config.default.ts': `export default { title: 'x', server: { port: 1 } }` }))
    expect(error.diagnostics).toMatchObject([{ code: 'VSA_E_CONFIG', file: 'config/config.default.ts' }])
  })

  it('有 model/ 时校验页面模型，错误阻止启动', async () => {
    const error = await failure(project({ 'model/product/model.ts': `export default { id: 'product' }` }))
    expect(error.diagnostics.some((d) => d.file === 'model/product/model.ts')).toBe(true)
  })
})

describe('Node 版本', () => {
  it('当前 Node 不能直接加载 .ts 时，装配失败的诊断指向 Node 版本与 importModule，而不是业务文件', async () => {
    const root = project({ 'config/config.default.ts': `export default { title: '零售后台' }` })
    const error = await failure(root, { importModule: createNativeImporter(() => false) })
    expect(error.diagnostics.map((d) => `${d.code} ${d.file}`)).toEqual(['VSA_E_SERVER_FILE config/config.default.ts'])
    expect(error.diagnostics[0]?.message).toContain('不能直接加载 TypeScript 文件')
    expect(error.diagnostics[0]?.hint).toContain('importModule')
  })
})
