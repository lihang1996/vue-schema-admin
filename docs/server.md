# 可选服务端：Fastify

[返回 README](../README.md) · [快速开始](getting-started.md) · [接入已有后端](backend.md) · [编码规范](coding-standards.md)

同时开发 Node 接口时，可以从同一个包的服务端入口装配控制器、服务、校验规则与中间件。Fastify 实例由宿主传入，框架不自带、不强制安装：纯前端项目不装 Fastify 也能构建与运行，纯服务端项目不装 Vue、Vue Router 与 Element Plus 也能运行。

## 环境

| 项目 | 要求 |
| --- | --- |
| Node.js | 包声明 `^22.18.0 \|\| >=24.0.0`，推荐 24（本次验收使用 24.14.0，另实测 22.24.0、24.24.0 通过）。服务端默认用 Node 原生方式加载 `.ts` 文件，依赖 Node 默认开启的类型剥离；Node 22.18 之前无法启动：入口文件本身是 `.ts` 时，Node 在进入框架之前就报 `Unknown file extension ".ts"`；入口是 `.mjs`、`.js` 或用 `tsx` 启动时，业务 `.ts` 由框架的加载器加载，框架会给出“当前 Node 不能直接加载 TypeScript 文件”的说明与两种出路 |
| Fastify | 5 |
| TypeScript | 建议 5.9。源码只能使用可擦除的语法，相对导入要写 `.ts` 扩展名 |

可以通过 `createAdminServer({ importModule })` 换成别的加载器，例如 `tsx` 或 `jiti`；传入后对 Node 版本没有额外要求。

## 装配顺序

`createAdminServer` 按固定顺序读取业务目录，与文件的导入顺序无关：

| 序 | 读取 | 位置 | 登记到 | 规则 |
| --- | --- | --- | --- | --- |
| 1 | 配置 | `config/` | `app.config` | 框架默认 → `config.default.ts` → `config.<env>.ts` → 显式参数，逐层深合并 |
| 2 | 中间件 | `app/middleware/` | `app.middlewares`，全局顺序写在 `app/middleware.ts` | 文件名即注册键 |
| 3 | 扩展 | `app/extend/` | `app.<名称>` | 拒绝覆盖已有名称；带 `close()` 的在关闭时逆序释放 |
| 4 | 服务 | `app/service/` | `app.service` | 首次访问时构造并缓存，构造函数里可以访问其他服务 |
| 5 | 控制器 | `app/controller/` | `app.controller` | 同上 |
| 6 | 校验规则 | `app/router-schema/` | `app.routerSchema` | 只能被路由按名称引用；登记了却没有路由引用会失败 |
| 7 | 路由 | `app/router/` | 直接注册 | 路径或方法重复即失败 |

文件名转驼峰作为注册键（`user-role.ts` → `userRole`），目录层级转对象层级（`admin/user.ts` → `admin.user`）。缺少可选目录可以启动；下面这些情况启动即失败，并一次报告全部问题，每条带来源文件与修复建议：处理器或规则的名字写错、路由重复、写接口没有声明请求体规则、两个文件得到同一个注册键、模块无法加载、扩展占用了保留名称。

项目根目录下存在 `model/` 时，服务端启动时也会编译页面定义，定义有错误同样拒绝启动。所以页面与接口放在同一个项目里时，一份坏定义在 `vsa check`、浏览器和服务端三处得到同一份诊断。

## 示例项目

下面的服务实现了[接入已有后端](backend.md)约定的供应商接口：登录与会话、两个工作区、供应商的增删改查、状态变更、备注与城市候选。[数据提供器](data-provider.md)与[身份与权限](auth.md)里的前端不需要任何修改就能对接它。

```text
supplier-api/
├── package.json
├── tsconfig.json
├── serve.ts
├── config/
│   ├── config.default.ts
│   └── config.local.ts
├── shared/
│   └── fields.ts                 写接口共用的字段规则
└── app/
    ├── middleware/auth.ts
    ├── extend/db.ts              内存数据，演示扩展的写法
    ├── service/auth.ts
    ├── service/supplier.ts
    ├── controller/auth.ts
    ├── controller/supplier.ts
    ├── router/api.ts
    └── router-schema/            每个文件是一条接口的规则
```

```json file=package.json
{
  "name": "supplier-api",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node --env-file-if-exists=.env serve.ts",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@lh199.123/vue-schema-admin": "file:./vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz",
    "fastify": "5.12.9"
  },
  "devDependencies": {
    "@types/node": "24.19.5",
    "typescript": "5.9.3"
  }
}
```

```json file=tsconfig.json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023"],
    "types": ["node"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "erasableSyntaxOnly": true,
    "allowImportingTsExtensions": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["serve.ts", "app/**/*.ts", "config/**/*.ts", "shared/**/*.ts"]
}
```

`erasableSyntaxOnly` 让类型检查与 Node 的类型剥离保持一致：不能使用枚举、参数属性这类需要转换的语法。

### 入口与配置

```ts file=serve.ts
import Fastify from 'fastify'
import { createAdminServer } from '@lh199.123/vue-schema-admin/server'

/** 接口服务入口：提供 Fastify 工厂、装配业务目录、监听并在退出时关闭。 */
const server = await createAdminServer({ fastify: Fastify, env: process.env['VSA_ENV'] ?? 'local' })
const address = await server.listen()
console.log(`接口服务已启动：${address}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void server.close())
}
```

```ts file=config/config.default.ts
import { defineConfig } from '@lh199.123/vue-schema-admin'

/** 前后端共用的配置：只能写框架认识的键，未知键会让启动失败。 */
export default defineConfig({
  title: '供应商后台',
  base: '/admin/',
  apiBase: '/api/',
})
```

```ts file=config/config.local.ts
/**
 * 本地环境的服务端配置：只在 Node 侧读取，不会进入浏览器包。
 * 可以写 server 设置，也可以写业务自己的键（如数据库地址）。
 */
const env = process.env

export default {
  server: { host: '127.0.0.1', port: Number(env['PORT'] ?? '7002') },
}
```

`server` 有四个键：`host`（默认 `127.0.0.1`）、`port`（默认 `7001`，传 `0` 由系统分配）、`bodyLimit`（请求体上限，默认 1 MiB）、`logger`（是否打开 Fastify 日志，默认关闭）。合并结果记在 `app.configSources`，每个配置键都能查到来自哪个文件。环境名找不到对应文件时启动失败并列出可用的环境。

### 扩展

```ts file=app/extend/db.ts
import { defineExtend } from '@lh199.123/vue-schema-admin/server'

export interface SupplierRow {
  id: string
  version: number
  name: string
  /** 项目覆盖里可以移除联系方式，记录里可能没有这两个字段。 */
  contact?: string
  phone?: string
  region: string
  city: string
  level: number
  annualAmount: number
  settlement?: string
  status: 'active' | 'inactive'
  noteCount: number
  createdAt: string
}

export interface Note {
  id: string
  supplierId: string
  content: string
  by: string
  at: string
}

export interface Database {
  suppliers: Map<string, SupplierRow[]>
  notes: Map<string, Note[]>
}

declare module '@lh199.123/vue-schema-admin/server' {
  interface ServerApp {
    /** 内存数据，见 app/extend/db.ts。 */
    readonly db: Database
  }
}

const CITIES: Readonly<Record<string, readonly string[]>> = { east: ['上海', '杭州', '南京'], south: ['广州', '深圳'], north: ['北京', '天津'] }

function seed(prefix: string, count: number): SupplierRow[] {
  const regions = Object.keys(CITIES)
  return Array.from({ length: count }, (_, i) => {
    const region = regions[i % regions.length] ?? 'east'
    return {
      id: `S-${String(i + 1).padStart(3, '0')}`,
      version: 1,
      name: i === 0 ? `${prefix}云杉商贸` : `${prefix}合作供应商 ${i + 1}`,
      contact: `联系人${i + 1}`,
      phone: `1390000${String(i).padStart(4, '0')}`,
      region,
      city: CITIES[region]?.[i % (CITIES[region]?.length ?? 1)] ?? '',
      level: (i % 5) + 1,
      annualAmount: 100000 + i * 25000,
      status: i % 6 === 5 ? 'inactive' : 'active',
      noteCount: 0,
      createdAt: `2025-${String((i % 12) + 1).padStart(2, '0')}-10T08:00:00.000+08:00`,
    }
  })
}

/** 内存数据，只用于演示。真实项目在这里建立数据库连接并实现 close()，服务关闭时会被调用。 */
export default defineExtend(
  (app): Database => {
    void app
    return {
      suppliers: new Map([
        ['east', seed('华东', 43)],
        ['north', seed('华北', 12)],
      ]),
      notes: new Map(),
    }
  },
)
```

声明合并让 `app.db` 在服务与控制器里有类型。通过声明合并补充的服务类型见下一节的 `ServiceMap`。

### 服务

```ts file=app/service/auth.ts
import { randomUUID } from 'node:crypto'
import { Service } from '@lh199.123/vue-schema-admin/server'
import type SupplierService from './supplier.ts'

/** 演示账号，口令都是 demo，只在本机使用。 */
interface Account {
  readonly id: string
  readonly username: string
  readonly password: string
  readonly name: string
  readonly abilities: readonly string[]
  readonly workspaces: readonly string[]
}

const ACCOUNTS: readonly Account[] = [
  { id: 'u-admin', username: 'admin', password: 'demo', name: '采购管理员', abilities: ['*'], workspaces: ['east', 'north'] },
  { id: 'u-buyer', username: 'buyer', password: 'demo', name: '采购员', abilities: ['supplier.view', 'supplier.create', 'supplier.edit', 'supplier.note'], workspaces: ['east'] },
  { id: 'u-viewer', username: 'viewer', password: 'demo', name: '访客', abilities: ['supplier.view'], workspaces: ['east'] },
]

const LABELS: Readonly<Record<string, string>> = { east: '华东', north: '华北' }

/** 认证通过后的身份：谁、在哪个工作区、在这个工作区里有哪些能力。 */
export interface Identity {
  readonly user: { readonly id: string; readonly name: string }
  readonly workspace: string
  readonly abilities: readonly string[]
}

/** 会话信息，形状与前端 SessionInfo 一致。 */
export function sessionOf(identity: Identity, workspaces: readonly string[]): object {
  return {
    user: identity.user,
    abilities: identity.abilities,
    workspaces: workspaces.map((id) => ({ id, label: LABELS[id] ?? id })),
    workspace: identity.workspace,
  }
}

export function can(identity: Identity, ability: string): boolean {
  return identity.abilities.includes('*') || identity.abilities.includes(ability)
}

declare module '@lh199.123/vue-schema-admin/server' {
  interface ServiceMap {
    auth: AuthService
    supplier: SupplierService
  }
}

export default class AuthService extends Service {
  /** 令牌 → 账号 id。只在进程内存里，重启后需要重新登录。 */
  private readonly tokens = new Map<string, string>()

  login(username: string, password: string): { token: string; session: object } | null {
    const account = ACCOUNTS.find((item) => item.username === username)
    if (!account || account.password !== password) return null
    const token = randomUUID()
    this.tokens.set(token, account.id)
    const first = account.workspaces[0] ?? 'east'
    return { token, session: sessionOf(this.identityOf(account, first), account.workspaces) }
  }

  /** 令牌无效时返回 null。 */
  verify(token: string): { id: string; name: string } | null {
    const account = ACCOUNTS.find((item) => item.id === this.tokens.get(token))
    return account ? { id: account.id, name: account.name } : null
  }

  workspacesOf(userId: string): readonly string[] {
    return ACCOUNTS.find((item) => item.id === userId)?.workspaces ?? []
  }

  /** 用户在该工作区下的身份；不属于该工作区时返回 null。 */
  identity(userId: string, workspace: string): Identity | null {
    const account = ACCOUNTS.find((item) => item.id === userId)
    return account && account.workspaces.includes(workspace) ? this.identityOf(account, workspace) : null
  }

  private identityOf(account: Account, workspace: string): Identity {
    return { user: { id: account.id, name: account.name }, workspace, abilities: account.abilities }
  }
}
```

```ts file=app/service/supplier.ts
import { HttpError, Service } from '@lh199.123/vue-schema-admin/server'
import type { Note, SupplierRow } from '../extend/db.ts'
import { can, type Identity } from './auth.ts'

/** 写接口可以提交的字段。 */
export type Writable = Omit<SupplierRow, 'id' | 'version' | 'status' | 'noteCount' | 'createdAt'>
/** 新建时年合作金额与结算方式可以不填。 */
export type CreateInput = Omit<Writable, 'annualAmount'> & { readonly annualAmount?: number }

export interface ListParams {
  readonly page: number
  readonly pageSize: number
  readonly sort: readonly { field: string; dir: 'asc' | 'desc' }[]
  /** 没有传的查询条件是 null。 */
  readonly keyword: string | null
  readonly contact: string | null
  readonly status: readonly string[]
  readonly region: string | null
  readonly city: string | null
  readonly level: number | null
  readonly minAmount: number | null
  readonly maxAmount: number | null
  readonly createdFrom: string | null
  readonly createdTo: string | null
}

const CITIES: Readonly<Record<string, readonly string[]>> = { east: ['上海', '杭州', '南京'], south: ['广州', '深圳'], north: ['北京', '天津'] }
const SORTABLE: readonly string[] = ['name', 'level', 'annualAmount', 'createdAt']

const compare = (a: unknown, b: unknown): number => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)))

/** 供应商的业务规则：数据范围按工作区限定，每次写入都检查能力与版本。字段的格式由路由规则校验。 */
export default class SupplierService extends Service {
  cities(region: string | null): { value: string; label: string }[] {
    return (CITIES[region ?? ''] ?? []).map((city) => ({ value: city, label: city }))
  }

  list(auth: Identity, p: ListParams): { items: SupplierRow[]; total: number } {
    const found = this.rows(auth.workspace).filter(
      (row) =>
        row.name.includes(p.keyword ?? '') &&
        (row.contact ?? '').includes(p.contact ?? '') &&
        (p.status.length === 0 || p.status.includes(row.status)) &&
        (!p.region || row.region === p.region) &&
        (!p.city || row.city === p.city) &&
        (p.level === null || row.level === p.level) &&
        (p.minAmount === null || row.annualAmount >= p.minAmount) &&
        (p.maxAmount === null || row.annualAmount <= p.maxAmount) &&
        (p.createdFrom === null || Date.parse(row.createdAt) >= Date.parse(p.createdFrom)) &&
        (p.createdTo === null || Date.parse(row.createdAt) < Date.parse(p.createdTo)),
    )
    // 稳定排序：先按主键有序，再按规则倒序逐个排
    const sorted = [...found].sort((a, b) => a.id.localeCompare(b.id))
    for (const { field, dir } of [...p.sort].reverse()) {
      if (!SORTABLE.includes(field)) continue
      const key = field as keyof SupplierRow
      sorted.sort((a, b) => compare(a[key], b[key]) * (dir === 'desc' ? -1 : 1))
    }
    const start = (p.page - 1) * p.pageSize
    return { items: sorted.slice(start, start + p.pageSize), total: sorted.length }
  }

  getOne(auth: Identity, id: string): SupplierRow {
    return this.rowOf(auth, id)
  }

  create(auth: Identity, input: CreateInput): { id: string } {
    this.require(auth, 'supplier.create', '新建供应商')
    const { annualAmount = 0, ...fields } = input
    this.checkCity(fields.region, fields.city)
    const rows = this.rows(auth.workspace)
    const id = `S-${String(rows.length + 1000).padStart(4, '0')}`
    rows.push({ id, version: 1, status: 'active', noteCount: 0, createdAt: new Date().toISOString(), annualAmount, ...fields })
    return { id }
  }

  /** patch 只含提交的字段；版本不一致返回 409。 */
  update(auth: Identity, id: string, patch: Partial<Writable>, version: number): SupplierRow {
    this.require(auth, 'supplier.edit', '修改供应商')
    const row = this.rowOf(auth, id)
    if (row.version !== version) throw conflict()
    this.checkCity(patch.region ?? row.region, patch.city ?? row.city)
    Object.assign(row, patch, { version: row.version + 1 })
    return row
  }

  remove(auth: Identity, id: string): void {
    this.require(auth, 'supplier.remove', '删除供应商')
    const rows = this.rows(auth.workspace)
    rows.splice(rows.indexOf(this.rowOf(auth, id)), 1)
  }

  setStatus(auth: Identity, id: string, status: 'active' | 'inactive', version: number): SupplierRow {
    this.require(auth, 'supplier.edit', '修改供应商')
    const row = this.rowOf(auth, id)
    if (row.version !== version) throw conflict()
    Object.assign(row, { status, version: row.version + 1 })
    return row
  }

  addNote(auth: Identity, id: string, content: string): Note {
    this.require(auth, 'supplier.note', '添加备注')
    const row = this.rowOf(auth, id)
    const notes = this.app.db.notes.get(auth.workspace) ?? []
    const note: Note = { id: `N-${notes.length + 1}`, supplierId: row.id, content, by: auth.user.name, at: new Date().toISOString() }
    notes.push(note)
    this.app.db.notes.set(auth.workspace, notes)
    row.noteCount += 1
    return note
  }

  notes(auth: Identity, id: string): Note[] {
    return (this.app.db.notes.get(auth.workspace) ?? []).filter((note) => note.supplierId === this.rowOf(auth, id).id)
  }

  /** 跨字段规则：城市必须属于所选地区。 */
  private checkCity(region: string, city: string): void {
    if (!CITIES[region]?.includes(city)) throw new HttpError(400, 'SUPPLIER_E_INVALID', '提交的内容有误', { fields: [{ path: 'city', message: '城市不属于所选地区' }] })
  }

  private require(auth: Identity, ability: string, label: string): void {
    if (!can(auth, ability)) throw new HttpError(403, 'SUPPLIER_E_FORBIDDEN', `没有${label}的权限`)
  }

  private rows(workspace: string): SupplierRow[] {
    let rows = this.app.db.suppliers.get(workspace)
    if (!rows) {
      rows = []
      this.app.db.suppliers.set(workspace, rows)
    }
    return rows
  }

  private rowOf(auth: Identity, id: string): SupplierRow {
    const row = this.rows(auth.workspace).find((item) => item.id === id)
    if (!row) throw new HttpError(404, 'SUPPLIER_E_NOT_FOUND', '记录不存在或已被删除')
    return row
  }
}

function conflict(): HttpError {
  return new HttpError(409, 'SUPPLIER_E_CONFLICT', '这条记录已被他人修改，请核对后再保存')
}
```

业务规则都在服务里：`can` 按能力判断，`HttpError` 表示可预期的失败，框架把它转成统一错误体。字段的格式、长度与枚举由路由规则校验，服务只负责跨字段的规则（城市属于所选地区）、能力与版本。

### 控制器

控制器只做请求转换。方法返回值作为 JSON 响应，返回 `undefined` 时响应 `204`，需要其他状态码时调用 `ctx.status()`。

```ts file=app/controller/auth.ts
import { Controller, HttpError, type RequestContext } from '@lh199.123/vue-schema-admin/server'
import AuthService, { sessionOf, type Identity } from '../service/auth.ts'

/** 登录不需要凭证；会话接口经过 auth 中间件，身份在 ctx.state 里。 */
export default class AuthController extends Controller {
  login(ctx: RequestContext<{ readonly username: string; readonly password: string }>) {
    const result = (this.service.auth as AuthService).login(ctx.body.username, ctx.body.password)
    if (!result) throw new HttpError(401, 'SUPPLIER_E_LOGIN_FAILED', '账号或密码不正确')
    return result
  }

  session(ctx: RequestContext) {
    const auth = this.service.auth as AuthService
    const identity = identityOf(ctx)
    return sessionOf(identity, auth.workspacesOf(identity.user.id))
  }

  /** 切换工作区由服务端确认资格；没有资格时 403。 */
  workspace(ctx: RequestContext<{ readonly workspace: string }>) {
    const auth = this.service.auth as AuthService
    const identity = auth.identity(identityOf(ctx).user.id, ctx.body.workspace)
    if (!identity) throw new HttpError(403, 'SUPPLIER_E_FORBIDDEN_WORKSPACE', '你不在这个工作区里')
    return sessionOf(identity, auth.workspacesOf(identity.user.id))
  }
}

function identityOf(ctx: RequestContext): Identity {
  const identity = ctx.state['identity']
  if (!identity) throw new Error('auth 中间件没有运行：检查 app/middleware.ts 是否列出了它')
  return identity as Identity
}
```

```ts file=app/controller/supplier.ts
import { Controller, type RequestContext } from '@lh199.123/vue-schema-admin/server'
import type { Identity } from '../service/auth.ts'
import type { ListParams, Writable } from '../service/supplier.ts'

type CreateBody = Omit<Writable, 'annualAmount'> & { readonly annualAmount?: number }
type PatchBody = Partial<Writable> & { readonly version: number }

export default class SupplierController extends Controller {
  cities(ctx: RequestContext) {
    return { data: this.service.supplier.cities(text(ctx.query['region'])) }
  }

  list(ctx: RequestContext) {
    const q = ctx.query
    return {
      data: this.service.supplier.list(identityOf(ctx), {
        page: integer(q['page']) ?? 1,
        pageSize: integer(q['pageSize']) ?? 20,
        sort: parseSort(q['sort']),
        keyword: text(q['keyword']),
        contact: text(q['contact']),
        status: text(q['status'])?.split(',') ?? [],
        region: text(q['region']),
        city: text(q['city']),
        level: integer(q['level']),
        minAmount: integer(q['minAmount']),
        maxAmount: integer(q['maxAmount']),
        createdFrom: text(q['createdFrom']),
        createdTo: text(q['createdTo']),
      }),
    }
  }

  getOne(ctx: RequestContext) {
    // 单条记录直接返回记录本身，与数据提供器的解析一致；列表与候选包在 data 里。
    return this.service.supplier.getOne(identityOf(ctx), param(ctx))
  }

  create(ctx: RequestContext<CreateBody>) {
    ctx.status(201)
    return { data: this.service.supplier.create(identityOf(ctx), ctx.body) }
  }

  /** 只提交改过的字段：没有出现在请求体里的字段不会出现在 patch 里。 */
  update(ctx: RequestContext<PatchBody>) {
    const { version, ...patch } = ctx.body
    return this.service.supplier.update(identityOf(ctx), param(ctx), patch, version)
  }

  /** 返回 undefined：响应 204。 */
  remove(ctx: RequestContext) {
    this.service.supplier.remove(identityOf(ctx), param(ctx))
  }

  status(ctx: RequestContext<{ readonly status: 'active' | 'inactive'; readonly version: number }>) {
    return this.service.supplier.setStatus(identityOf(ctx), param(ctx), ctx.body.status, ctx.body.version)
  }

  addNote(ctx: RequestContext<{ readonly content: string }>) {
    ctx.status(201)
    return { data: this.service.supplier.addNote(identityOf(ctx), param(ctx), ctx.body.content) }
  }

  notes(ctx: RequestContext) {
    return { data: this.service.supplier.notes(identityOf(ctx), param(ctx)) }
  }
}

function identityOf(ctx: RequestContext): Identity {
  const identity = ctx.state['identity']
  if (!identity) throw new Error('auth 中间件没有运行')
  return identity as Identity
}

function param(ctx: RequestContext): string {
  const id = ctx.params['id']
  if (id === undefined) throw new Error('请求缺少路径参数 id')
  return id
}

/** 规则校验后的查询参数：没传的是 undefined，这里统一成 null，与服务里的查询条件类型一致。 */
function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

/** 框架的排序写成 field.dir，多项用逗号分隔，末尾总有主键升序。 */
function parseSort(value: unknown): ListParams['sort'] {
  return typeof value === 'string'
    ? value.split(',').flatMap((rule) => {
        const [field = '', dir = ''] = rule.split('.')
        return field !== '' && (dir === 'asc' || dir === 'desc') ? [{ field, dir }] : []
      })
    : []
}
```

`this.service.supplier` 的类型来自 `ServiceMap` 的声明合并，在 `app/service/auth.ts` 里补充。

### 中间件

中间件在解析请求体与校验之前运行，所以未登录（`401`）和不在该工作区（`403`）早于其他所有错误。中间件拿不到请求体，需要读请求体的检查放在控制器或服务里。

```ts file=app/middleware/auth.ts
import { defineMiddleware, HttpError } from '@lh199.123/vue-schema-admin/server'
import AuthService, { type Identity } from '../service/auth.ts'

/** 认证与工作区：先验令牌，再确认用户属于请求头指定的工作区，通过后把身份放进 ctx.state。 */
export default defineMiddleware((ctx) => {
  const header = ctx.headers['authorization']
  const token = typeof header === 'string' ? header.replace(/^Bearer\s+/i, '') : ''
  const user = token === '' ? null : (ctx.app.service.auth as AuthService).verify(token)
  if (!user) throw new HttpError(401, 'SUPPLIER_E_UNAUTHORIZED', '请先登录')
  const workspace = ctx.headers['x-vsa-workspace']
  const identity = typeof workspace === 'string' ? (ctx.app.service.auth as AuthService).identity(user.id, workspace) : null
  if (!identity) throw new HttpError(403, 'SUPPLIER_E_FORBIDDEN_WORKSPACE', '你不在这个工作区里')
  ctx.state['identity'] = identity satisfies Identity
})
```

登录接口不能经过它，所以这个中间件不设为全局，由需要登录的路由各自声明 `middleware: ['auth']`（见下面的路由）。想让某个中间件对全部路由生效时，新建 `app/middleware.ts`，默认导出执行顺序：

```ts
// app/middleware.ts：全局中间件的执行顺序，写 app/middleware/ 下的注册键
export default ['trace', 'auth']
```

### 校验规则

路由的 `schema` 可以内联，也可以写成 `app/router-schema/` 下的文件并按名称引用。每个文件默认导出一个 `RouteSchema`，键与 Fastify 的 `schema` 选项一致：`params`、`querystring`（或 `query`）、`headers`、`body`、`response`。写接口（`POST`、`PUT`、`PATCH`）必须声明 `body`；对象规则没写 `additionalProperties` 时，框架逐层补上 `false`，未知的写入字段返回 `400`，不会被悄悄丢掉。

```ts file=shared/fields.ts
/** 写接口共用的字段规则。 */
export const WRITABLE = {
  name: { type: 'string', minLength: 1, maxLength: 60 },
  contact: { type: 'string', minLength: 1, maxLength: 20 },
  phone: { type: 'string', pattern: '^1\\d{10}$' },
  region: { type: 'string', enum: ['east', 'south', 'north'] },
  city: { type: 'string', minLength: 1, maxLength: 20 },
  level: { type: 'integer', minimum: 1, maximum: 5 },
  annualAmount: { type: 'integer', minimum: 0 },
  settlement: { type: 'string', enum: ['monthly', 'prepay'] },
} as const
```

```ts file=app/router-schema/login.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  body: { type: 'object', required: ['username', 'password'], properties: { username: { type: 'string', maxLength: 60 }, password: { type: 'string', maxLength: 60 } } },
})
```

```ts file=app/router-schema/workspace.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  body: { type: 'object', required: ['workspace'], properties: { workspace: { type: 'string', enum: ['east', 'north'] } } },
})
```

```ts file=app/router-schema/supplier-list.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

/** 列表查询：未声明的参数一律拒绝。 */
export default defineRouteSchema({
  query: {
    type: 'object',
    additionalProperties: false,
    properties: {
      page: { type: 'integer', minimum: 1 },
      pageSize: { type: 'integer', minimum: 1, maximum: 100 },
      sort: { type: 'string', maxLength: 100 },
      keyword: { type: 'string', maxLength: 60 },
      contact: { type: 'string', maxLength: 20 },
      status: { type: 'string', maxLength: 60 },
      region: { type: 'string', maxLength: 20 },
      city: { type: 'string', maxLength: 20 },
      level: { type: 'integer', minimum: 1, maximum: 5 },
      minAmount: { type: 'integer', minimum: 0 },
      maxAmount: { type: 'integer', minimum: 0 },
      createdFrom: { type: 'string', format: 'date-time' },
      createdTo: { type: 'string', format: 'date-time' },
    },
  },
})
```

```ts file=app/router-schema/supplier-cities.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  query: { type: 'object', additionalProperties: false, properties: { region: { type: 'string', enum: ['east', 'south', 'north'] } } },
})
```

```ts file=app/router-schema/supplier-id.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  params: { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1, maxLength: 40 } } },
})
```

```ts file=app/router-schema/supplier-create.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'
import { WRITABLE } from '../../shared/fields.ts'

/** 新建：年合作金额、结算方式与联系方式可以不填（项目覆盖里可以移除联系方式）。 */
export default defineRouteSchema({
  body: { type: 'object', required: ['name', 'region', 'city', 'level'], properties: WRITABLE },
})
```

```ts file=app/router-schema/supplier-patch.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'
import { WRITABLE } from '../../shared/fields.ts'

/** 更新：只提交改过的字段，必须带版本。 */
export default defineRouteSchema({
  body: { type: 'object', required: ['version'], properties: { ...WRITABLE, version: { type: 'integer', minimum: 1 } } },
})
```

```ts file=app/router-schema/supplier-status.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  body: { type: 'object', required: ['status', 'version'], properties: { status: { type: 'string', enum: ['active', 'inactive'] }, version: { type: 'integer', minimum: 1 } } },
})
```

```ts file=app/router-schema/supplier-note.ts
import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  body: { type: 'object', required: ['content'], properties: { content: { type: 'string', minLength: 1, maxLength: 200 } } },
})
```

### 路由

```ts file=app/router/api.ts
import { defineRoutes } from '@lh199.123/vue-schema-admin/server'

/** 一条路由 = 方法与路径 + 处理器 + 规则 + 可选的中间件。 */
export default defineRoutes({
  'POST /api/login': { handler: 'auth.login', schema: 'login' },

  'GET /api/session': { handler: 'auth.session', middleware: ['auth'] },
  'POST /api/session/workspace': { handler: 'auth.workspace', schema: 'workspace', middleware: ['auth'] },

  'GET /api/cities': { handler: 'supplier.cities', schema: 'supplierCities', middleware: ['auth'] },
  'GET /api/suppliers': { handler: 'supplier.list', schema: 'supplierList', middleware: ['auth'] },
  'POST /api/suppliers': { handler: 'supplier.create', schema: 'supplierCreate', middleware: ['auth'] },
  'GET /api/suppliers/:id': { handler: 'supplier.getOne', schema: 'supplierId', middleware: ['auth'] },
  'PATCH /api/suppliers/:id': { handler: 'supplier.update', schema: 'supplierPatch', middleware: ['auth'] },
  'DELETE /api/suppliers/:id': { handler: 'supplier.remove', schema: 'supplierId', middleware: ['auth'] },
  'POST /api/suppliers/:id/status': { handler: 'supplier.status', schema: 'supplierStatus', middleware: ['auth'] },
  'GET /api/suppliers/:id/notes': { handler: 'supplier.notes', schema: 'supplierId', middleware: ['auth'] },
  'POST /api/suppliers/:id/notes': { handler: 'supplier.addNote', schema: 'supplierNote', middleware: ['auth'] },
})
```

`handler` 是 `<控制器>.<方法>`，`schema` 是 `app/router-schema/` 的注册键（文件名转驼峰），`middleware` 是 `app/middleware/` 的注册键，在全局中间件之后运行。

## 启动与对接

```sh
npm install
npm run typecheck
npm start
```

默认监听 `http://127.0.0.1:7002`。让[数据提供器](data-provider.md)里的前端对接它：

```sh
npx vsa dev --api http://127.0.0.1:7002
```

`serve.ts` 读取环境名 `VSA_ENV`（这里默认 `local`），也可以通过 `--env-file` 指定端口等变量。

## 请求与响应约定

| 约定 | 说明 |
| --- | --- |
| 请求标识 | 合法的 `x-request-id` 请求头原样沿用，否则生成一个；响应头与错误体里都带上，控制器通过 `ctx.requestId` 读取 |
| 错误响应 | 抛出 `HttpError(status, code, message, { fields?, latest? })`，响应体统一为 `{ code, message, fields?, latest?, requestId }`；前端的字段错误定位读取 `fields` |
| 未处理的异常 | 返回 `500` 与通用说明，细节只进日志，不回传堆栈 |
| 校验失败 | 返回 `400` 与 `fields: [{ path, message }]`；请求体字段直接写字段名，查询与路径参数带 `query.`、`params.` 前缀 |
| 未知接口 | `404` |
| 空响应 | 控制器返回 `undefined` 时 `204` |
| 取消与释放 | 客户端断开或服务关闭时 `ctx.signal` 取消；用 `ctx.onCleanup(fn)` 登记的清理按逆序执行 |
| 关闭 | `server.close()` 可重复调用：停止接收新请求、取消在途请求、按逆序释放扩展 |

控制器的 `ctx`：

| 成员 | 说明 |
| --- | --- |
| `app` | 装配完成的服务端实例：`config`、`service`、`controller`、`middlewares`、`routerSchema`、`model` 与扩展 |
| `params`、`query`、`body` | 已按规则校验的路径参数、查询参数与请求体 |
| `headers` | 请求头 |
| `state` | 中间件与控制器之间传递数据 |
| `requestId`、`method`、`url`、`signal` | 请求标识、方法、路径与取消信号 |
| `status(code)` | 设置响应状态码 |
| `onCleanup(fn)` | 请求结束后执行的清理 |

## 依赖隔离

| 项目 | 需要安装 | 不需要 |
| --- | --- | --- |
| 纯服务端 | 框架、`fastify` | `vue`、`vue-router`、`element-plus`、`vite` |
| 纯前端 | 框架、`vue`、`vue-router`、`element-plus`、`vite`、`@vitejs/plugin-vue` | `fastify` |

服务端入口的类型只按结构描述 Fastify，不引用 `fastify` 的类型声明，所以前端项目在没有安装 Fastify 时也能通过类型检查。框架不依赖 Node 之外的运行库做装配；读取文件、加载模块都在服务端入口里完成，页面入口不会把它们带进浏览器包。
