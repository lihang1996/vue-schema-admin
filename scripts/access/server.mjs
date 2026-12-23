/**
 * 场景 B：纯服务端项目（server.md）。只安装框架与 Fastify，不装 Vue、Vue Router、Element Plus 与 Vite。
 *   1. 依赖树隔离与类型检查；
 *   2. 真实监听后的 HTTP 契约：未登录 401、校验 400、冲突 409、权限 403、空响应 204、请求标识；
 *   3. 同一套前端（场景 A 的生产产物）改为对接这个服务，重跑全部浏览器流程；
 *   4. 文档声称的启动失败：写接口没有请求体规则、处理器写错、未知环境。
 */
import { cpSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { http, startProcess } from './browser.mjs'
import { TGZ_NAME, withPreview } from './admin.mjs'
import { PKG, assertIsolation, sandboxOptions, write, writeExamples } from './lib.mjs'
import { adminSuite } from './suite-admin.mjs'

const FILES = [
  'package.json',
  'tsconfig.json',
  'serve.ts',
  'config/config.default.ts',
  'config/config.local.ts',
  'app/extend/db.ts',
  'app/service/auth.ts',
  'app/service/supplier.ts',
  'app/controller/auth.ts',
  'app/controller/supplier.ts',
  'app/middleware/auth.ts',
  'shared/fields.ts',
  'app/router-schema/login.ts',
  'app/router-schema/workspace.ts',
  'app/router-schema/supplier-list.ts',
  'app/router-schema/supplier-cities.ts',
  'app/router-schema/supplier-id.ts',
  'app/router-schema/supplier-create.ts',
  'app/router-schema/supplier-patch.ts',
  'app/router-schema/supplier-status.ts',
  'app/router-schema/supplier-note.ts',
  'app/router/api.ts',
]
const PASSWORD = 'demo'

/** 启动接口服务，跑完 fn 后关闭。 */
async function withApi(report, dir, port, fn, env = {}) {
  const so = sandboxOptions()
  const run = so.sandbox ? { command: 'sandbox-exec', args: ['-f', so.profile, 'npm', 'start'] } : { command: 'npm', args: ['start'] }
  const server = await startProcess(report, { name: 'Fastify 接口服务', ...run, cwd: dir, env: { PORT: String(port), ...env }, ready: /接口服务已启动/ })
  try {
    await fn(`http://127.0.0.1:${String(port)}`)
  } finally {
    await server.stop()
  }
}

async function login(api, username) {
  const response = await http('POST', `${api}/api/login`, { body: { username, password: PASSWORD } })
  return { authorization: `Bearer ${response.json?.token ?? ''}`, 'x-vsa-workspace': 'east' }
}

export async function runServer(report, { work, tgz, admin, shots, node22 }) {
  const dir = path.join(work, 'supplier-api')
  writeExamples(
    dir,
    FILES.map((file) => ['server.md', file]),
  )
  mkdirSync(path.join(dir, 'vendor'))
  cpSync(tgz, path.join(dir, 'vendor', TGZ_NAME))
  const so = sandboxOptions()
  const sandboxed = (name, command, args, options = {}) => report.run(name, command, args, { cwd: dir, ...so, ...options })
  const port = admin.ports.fastify

  report.section('场景 B · 纯服务端项目')
  sandboxed('安装依赖（框架与 Fastify）', 'npm', ['install', '--no-audit', '--no-fund'])
  assertIsolation(report, dir, { forbidden: ['vue', 'vue-router', 'element-plus', 'vite', '@vitejs/plugin-vue'], required: ['fastify'], label: '纯服务端项目' })
  sandboxed('npm run typecheck（没有 DOM 库，只引用 Node 类型）', 'npm', ['run', 'typecheck'])
  const probe = `
    import { createAdminServer, HttpError, Controller, Service } from '${PKG}/server'
    const missing = (name) => { try { import.meta.resolve(name); return false } catch { return true } }
    const result = { entry: typeof createAdminServer, helpers: [typeof HttpError, typeof Controller, typeof Service], noBrowser: typeof globalThis.document === 'undefined', missing: ['vue', 'vue-router', 'element-plus', 'vite'].filter(missing) }
    console.log(JSON.stringify(result))
    if (result.entry !== 'function' || !result.noBrowser || result.missing.length !== 4) process.exit(1)
  `
  const runtime = sandboxed('运行时：服务端入口可导入，解析不到 Vue、Vite 与 Element Plus', 'node', ['--input-type=module', '-e', probe])
  report.check('进程里没有 document，四个前端包都解析不到', /"missing":\["vue","vue-router","element-plus","vite"\]/.test(runtime.out), runtime.out)

  await withApi(report, dir, port, async (api) => {
    const anonymous = await http('GET', `${api}/api/suppliers`)
    report.check('HTTP：未登录返回 401 与统一错误体', anonymous.status === 401 && anonymous.json?.code === 'SUPPLIER_E_UNAUTHORIZED' && typeof anonymous.json?.requestId === 'string' && anonymous.headers.get('x-request-id') === anonymous.json?.requestId, anonymous.text)
    const echo = await http('GET', `${api}/api/suppliers`, { headers: { 'x-request-id': 'req_t74_echo' } })
    report.check('HTTP：合法的 x-request-id 原样沿用', echo.headers.get('x-request-id') === 'req_t74_echo' && echo.json?.requestId === 'req_t74_echo', echo.text)
    const bad = await http('POST', `${api}/api/login`, { body: { username: 'admin', password: 'wrong' } })
    report.check('HTTP：登录失败 401', bad.status === 401 && bad.json?.code === 'SUPPLIER_E_LOGIN_FAILED', bad.text)
    const adminHeaders = await login(api, 'admin')
    const session = await http('GET', `${api}/api/session`, { headers: adminHeaders })
    report.check('HTTP：会话返回能力与可切换的工作区', session.status === 200 && session.json?.abilities?.[0] === '*' && session.json?.workspaces?.length === 2 && session.json?.workspace === 'east', session.text)
    const switched = await http('POST', `${api}/api/session/workspace`, { headers: adminHeaders, body: { workspace: 'north' } })
    report.check('HTTP：切换工作区由服务端确认', switched.status === 200 && switched.json?.workspace === 'north', switched.text)
    const denied = await http('POST', `${api}/api/session/workspace`, { headers: await login(api, 'viewer'), body: { workspace: 'north' } })
    report.check('HTTP：没有资格的工作区 403', denied.status === 403 && denied.json?.code === 'SUPPLIER_E_FORBIDDEN_WORKSPACE', denied.text)

    const page1 = await http('GET', `${api}/api/suppliers?page=1&pageSize=20&region=east`, { headers: adminHeaders })
    const page2 = await http('GET', `${api}/api/suppliers?page=2&pageSize=20&region=east`, { headers: adminHeaders })
    report.check('HTTP：分页与筛选', page1.json?.data?.items?.length === 15 && page1.json?.data?.total === 15 && page2.json?.data?.items?.length === 0, page1.text.slice(0, 120))
    const sorted = await http('GET', `${api}/api/suppliers?sort=annualAmount.desc,id.asc&pageSize=50`, { headers: adminHeaders })
    report.check('HTTP：排序按规则生效', sorted.json?.data?.items?.[0]?.id === 'S-043', sorted.text.slice(0, 200))
    const unknownQuery = await http('GET', `${api}/api/suppliers?x=1`, { headers: adminHeaders })
    report.check('HTTP：未声明的查询参数被拒绝，字段路径带 query. 前缀', unknownQuery.status === 400 && unknownQuery.json?.fields?.[0]?.path === 'query.x', unknownQuery.text)
    const cities = await http('GET', `${api}/api/cities?region=east`, { headers: adminHeaders })
    report.check('HTTP：城市候选', cities.json?.data?.length === 3, cities.text)

    const valid = { name: '接口测试供应商', contact: '李四', phone: '13900002222', region: 'east', city: '上海', level: 5, annualAmount: 100 }
    const extra = await http('POST', `${api}/api/suppliers`, { headers: adminHeaders, body: { ...valid, foo: 1 } })
    report.check('HTTP：未知写入字段 400，字段路径直接写字段名', extra.status === 400 && extra.json?.fields?.[0]?.path === 'foo', extra.text)
    const missingName = await http('POST', `${api}/api/suppliers`, { headers: adminHeaders, body: { ...valid, name: undefined } })
    report.check('HTTP：缺少必填字段 400', missingName.status === 400 && missingName.json?.fields?.some((field) => field.path === 'name'), missingName.text)
    const wrongCity = await http('POST', `${api}/api/suppliers`, { headers: adminHeaders, body: { ...valid, region: 'north', city: '上海' } })
    report.check('HTTP：服务里的业务规则带出字段错误', wrongCity.status === 400 && wrongCity.json?.code === 'SUPPLIER_E_INVALID' && wrongCity.json?.fields?.[0]?.message === '城市不属于所选地区', wrongCity.text)
    const created = await http('POST', `${api}/api/suppliers`, { headers: adminHeaders, body: valid })
    const id = created.json?.data?.id
    report.check('HTTP：新建返回 201 与编号', created.status === 201 && typeof id === 'string', created.text)
    const one = await http('GET', `${api}/api/suppliers/${id ?? ''}`, { headers: adminHeaders })
    report.check('HTTP：详情带版本，默认值已补齐', one.json?.version === 1 && one.json?.annualAmount === 100 && one.json?.status === 'active', one.text)
    const stale = await http('PATCH', `${api}/api/suppliers/${id ?? ''}`, { headers: adminHeaders, body: { contact: '改', version: 99 } })
    report.check('HTTP：版本过期 409', stale.status === 409 && stale.json?.code === 'SUPPLIER_E_CONFLICT', stale.text)
    const patched = await http('PATCH', `${api}/api/suppliers/${id ?? ''}`, { headers: adminHeaders, body: { contact: '王五', version: 1 } })
    report.check('HTTP：更新只改提交的字段并升版本', patched.json?.contact === '王五' && patched.json?.version === 2 && patched.json?.name === valid.name, patched.text)
    const status = await http('POST', `${api}/api/suppliers/${id ?? ''}/status`, { headers: adminHeaders, body: { status: 'inactive', version: 2 } })
    report.check('HTTP：状态变更', status.json?.status === 'inactive' && status.json?.version === 3, status.text)
    const note = await http('POST', `${api}/api/suppliers/${id ?? ''}/notes`, { headers: adminHeaders, body: { content: '接口添加的备注' } })
    const notes = await http('GET', `${api}/api/suppliers/${id ?? ''}/notes`, { headers: adminHeaders })
    report.check('HTTP：添加备注 201 并可读取', note.status === 201 && notes.json?.data?.length === 1 && notes.json?.data?.[0]?.content === '接口添加的备注', `${note.text}\n${notes.text}`)

    const buyer = await login(api, 'buyer')
    const buyerCreate = await http('POST', `${api}/api/suppliers`, { headers: buyer, body: { name: '采购员建的', contact: '赵六', phone: '13900003333', region: 'east', city: '杭州', level: 2 } })
    report.check('HTTP：没有改金额能力的账号不填金额也能新建', buyerCreate.status === 201, buyerCreate.text)
    const buyerDelete = await http('DELETE', `${api}/api/suppliers/${id ?? ''}`, { headers: buyer })
    report.check('HTTP：没有能力的写入 403', buyerDelete.status === 403 && buyerDelete.json?.code === 'SUPPLIER_E_FORBIDDEN', buyerDelete.text)
    const viewerPatch = await http('PATCH', `${api}/api/suppliers/${id ?? ''}`, { headers: await login(api, 'viewer'), body: { name: '越权', version: 3 } })
    report.check('HTTP：只读账号写入 403', viewerPatch.status === 403, viewerPatch.text)
    const removed = await http('DELETE', `${api}/api/suppliers/${id ?? ''}`, { headers: adminHeaders })
    const gone = await http('GET', `${api}/api/suppliers/${id ?? ''}`, { headers: adminHeaders })
    report.check('HTTP：删除 204 无正文，之后 404', removed.status === 204 && removed.text === '' && gone.status === 404 && gone.json?.code === 'SUPPLIER_E_NOT_FOUND', `${removed.status} '${removed.text}'\n${gone.text}`)
    const notFound = await http('GET', `${api}/api/nope`, { headers: adminHeaders })
    report.check('HTTP：未知接口 404 并带请求标识', notFound.status === 404 && notFound.json?.code === 'VSA_E_NOT_FOUND' && typeof notFound.json?.requestId === 'string', notFound.text)
    const badJson = await http('POST', `${api}/api/suppliers`, { headers: adminHeaders, raw: '{' })
    report.check('HTTP：非法 JSON 有明确分类', badJson.status === 400 && badJson.json?.code === 'VSA_E_BAD_JSON', badJson.text)
  })
  const closed = await http('GET', `http://127.0.0.1:${String(port)}/api/login`).catch(() => null)
  report.check('HTTP：close() 之后端口不再接受连接', closed === null)

  if (node22) await runOlderNode(report, { dir, admin, bin: node22 })

  // 同一套前端改为对接 Fastify 服务端：数据提供器不需要任何修改。
  report.section('场景 B · 全栈：场景 A 的前端对接可选服务端')
  await withApi(report, dir, port, () =>
    withPreview(report, admin.dir, { backendPort: port, previewPort: admin.ports.previewFull, backend: 'fastify' }, (ctx) =>
      adminSuite(report, { ...ctx, label: '对接 Fastify 服务端', shots: { list: shots.fullstack, narrow: shots.narrow, dark: shots.dark } }),
    ),
  )

  report.section('场景 B · 启动失败与文档一致')
  const router = path.join(dir, 'app/router/api.ts')
  const original = readFileSync(router, 'utf8')
  const fails = (name, source, pattern) => {
    write(dir, 'app/router/api.ts', source)
    const result = sandboxed(name, 'npm', ['start'], { expect: 1, env: { PORT: String(admin.ports.fastify + 1) } })
    report.check(`${name}：给出可定位的诊断`, pattern.test(result.out), result.out.slice(-1500))
  }
  fails('写接口没有声明请求体规则时启动失败', original.replace("schema: 'supplierCreate', ", ''), /写接口 POST 没有声明 body 规则[\s\S]*app\/router\/api\.ts/)
  fails('处理器名字写错时启动失败并给出候选', original.replace("handler: 'supplier.getOne'", "handler: 'supplier.getone'"), /找不到处理器 "supplier.getone"[\s\S]*你是不是想写/)
  write(dir, 'app/router/api.ts', original)
  const env = sandboxed('未知环境名时启动失败并列出可用环境', 'npm', ['start'], { expect: 1, env: { VSA_ENV: 'prod', PORT: String(admin.ports.fastify + 1) } })
  report.check('诊断列出可用的环境', /找不到环境 "prod"[\s\S]*可用的环境：local/.test(env.out), env.out.slice(-1500))
  write(dir, 'app/router/api.ts', original.replace("schema: 'supplierNote', ", ''))
  const unused = sandboxed('登记了却没有路由引用的规则文件', 'npm', ['start'], { expect: 1, env: { PORT: String(admin.ports.fastify + 1) } })
  report.check('诊断指出未被引用的规则', /VSA_E_SCHEMA_UNUSED[\s\S]*supplierNote/.test(unused.out), unused.out.slice(-1500))
  write(dir, 'app/router/api.ts', original)
  sandboxed('恢复后可以启动（类型检查）', 'npm', ['run', 'typecheck'])
  return { dir }
}

/**
 * 换一个没有默认开启类型剥离的 Node 版本（由 --node22 指定其 bin 目录）：
 * 前端命令照常可用，服务端入口给出可定位的错误。用来支撑文档里的环境要求。
 */
export async function runOlderNode(report, { dir, admin, bin }) {
  report.section(`换一个 Node 版本（${bin}）`)
  const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}` }
  const version = report.run('node -v', 'node', ['-v'], { cwd: dir, env })
  report.check('确实换成了另一个 Node 版本', version.ok && version.out !== process.version, `当前 ${process.version}，切换后 ${version.out}`)
  if (!report.steps.at(-1).ok) return
  report.run('旧版 Node：vsa check 可用', 'npx', ['vsa', 'check'], { cwd: admin.dir, env })
  report.run('旧版 Node：vsa build 可用', 'npx', ['vsa', 'build'], { cwd: admin.dir, env })
  // 入口文件本身是 .ts：Node 在进入框架之前就拒绝加载，给出 Node 自己的报错。
  const serve = report.run('旧版 Node：直接运行 .ts 入口失败', 'npm', ['start'], { cwd: dir, env, expect: 1 })
  report.check('Node 自己的报错指明是入口文件的 .ts 扩展名', /ERR_UNKNOWN_FILE_EXTENSION[\s\S]*serve\.ts/.test(serve.out), serve.out.slice(-900))
  // 入口是 .mjs（或用 tsx 启动）时，业务 .ts 由框架的加载器加载：框架给出指向 Node 版本与 importModule 的说明。
  const entry = `import Fastify from 'fastify'; import { createAdminServer } from '${PKG}/server'; const server = await createAdminServer({ fastify: Fastify, root: process.cwd(), env: 'local' }); await server.listen()`
  const loaded = report.run('旧版 Node：.mjs 入口装配业务目录失败', 'node', ['--input-type=module', '-e', entry], { cwd: dir, env, expect: 1 })
  report.check('框架的诊断指向 Node 版本与 importModule，而不是业务文件的语法', /不能直接加载 TypeScript 文件[\s\S]*换用 Node 22\.18/.test(loaded.out) && /VSA_E_SERVER_FILE/.test(loaded.out), loaded.out.slice(-900))
  // 换回验收用的 Node 之后重新构建，后面的场景用的是这份产物。
  report.run('换回当前 Node：vsa build', 'npx', ['vsa', 'build'], { cwd: admin.dir })
}
