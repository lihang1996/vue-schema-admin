# 数据提供器：把接口映射成契约

[返回 README](../README.md) · [快速开始](getting-started.md) · [模型](model.md) · [接入已有后端](backend.md)

数据提供器放在 `app/api/<键>.ts`，默认导出一个对象，文件名就是模型里的 `provider`。页面只和它打交道：取消、超时、错误分类、查询缓存与刷新都由框架处理，它只负责两件事——把框架的查询翻译成后端的请求，把后端的返回翻译回框架的契约。

## 契约

| 方法 | 必要性 | 说明 |
| --- | --- | --- |
| `list(query, ctx)` | 必须 | 返回 `{ rows, total }`，或 `{ rows, total, next }` 进入游标模式 |
| `getOne(id, ctx)` | 可选 | 返回 `{ record, version? }`。实现了它，列表里的名称才能点进详情 |
| `create(values, ctx)` | 可选 | `values` 只含可写且已填写的字段。可以不返回 |
| `update(id, patch, ctx)` | 可选 | `patch` 只含相对打开时有变化的可写字段；`ctx.version` 是打开时读到的版本 |
| `remove(id, ctx)` | 可选 | 删除；接口返回 `204` 时直接返回即可，框架生成回执 |
| `actions` | 可选 | 模型里声明的其他动作的执行器，键为动作 `id`；批量动作逐条调用 |
| `options` | 可选 | 远程候选，键为 `source: 'provider'` 的枚举字段 `id`；`deps` 是 `dependsOn` 字段的当前值 |

`create` 与 `edit` 是否出现取决于提供器实现了什么：有 `getOne` 与 `update` 才有编辑，有 `create` 才有新建。只读页面只实现 `list` 即可，框架不会出现任何写入入口。

### 列表查询 `query`

| 键 | 说明 |
| --- | --- |
| `view` | 发起请求的视图 `id`，默认视图为 `main`；视图特有的默认条件据此加上 |
| `page` | 从 1 开始的页码 |
| `pageSize` | 每页条数，来自配置的 `pageSize` |
| `filters` | 已应用的条件数组 `{ field, op, value }`，条件之间为“且”；值的形状见[模型 · 筛选](model.md#筛选-filter) |
| `sort` | 有序的排序数组 `{ field, dir }`，末尾总是带有主键升序，保证翻页稳定 |
| `cursor` | 游标模式下取下一页用的游标，第一页为 `null`；页码模式下恒为 `null` |

### 返回

```ts
// 页码模式：服务端提供总数
return { rows, total }
// 游标模式：写了 next 键（哪怕是 null）就进入游标模式，列表降级为上一页 / 下一页
return { rows, total: null, next: cursor ?? null }
```

### 上下文 `ctx`

| 键 | 说明 |
| --- | --- |
| `request` | 实例的请求客户端：自动附加凭证与请求标识、超时、取消、错误分类、`401` 共享续期。签名见下文 |
| `signal` | 页面离开或发起新查询时取消；把它传给请求 |
| `workspace` | 当前工作区 `id`，未接入工作区时为 `null` |
| `operation` | 仅写入：本次写入的操作标识，放进请求头 `x-operation-id`；超时或断网后用它向服务端核实 |
| `version` | 仅 `update`：打开编辑时读到的版本 |
| `appId`、`generation`、`locale`、`timeZone`、`requestId` | 实例、会话代次与格式化上下文 |

凭证不在 `ctx` 里。框架的请求客户端在每次发送前调用会话来源的 `headers()`，见[身份与权限](auth.md)。

### 请求客户端

```ts
const body = await ctx.request<{ items: Supplier[] }>({ url: 'suppliers', query: { page, pageSize }, signal: ctx.signal })
```

| 选项 | 说明 |
| --- | --- |
| `url` | 相对 `apiBase` 的路径，或以 `/` 开头的绝对路径，或完整地址 |
| `method` | `GET`、`HEAD`、`POST`、`PUT`、`PATCH`、`DELETE`，默认 `GET` |
| `query` | 查询参数；`null` 与 `undefined` 省略，数组展开为同名多值 |
| `body` | JSON 请求体 |
| `headers` | 追加的请求头 |
| `signal` | 取消信号，通常传 `ctx.signal` |
| `operation` | 写入的操作标识，通常传 `ctx.operation` |
| `timeout` | 覆盖实例的默认超时（毫秒） |

响应按 `content-type` 解析为 JSON 或文本；`204` 与空正文返回 `undefined`。非 2xx 时抛出 `RequestError`，`kind` 是[接入已有后端](backend.md)里的分类，`fields` 是字段错误，`detail` 保留响应体。

## 完整示例

下面是供应商接口映射的完整版本。后端的列表返回是 `{ data: { items, total } }`，单条记录直接返回记录本身，分页用 `page` 与 `pageSize`，与框架的契约并不相同，转换都在这里完成。

先写一个小的请求辅助函数。放在 `app/lib/` 下，框架不会把它当成数据提供器：

```ts file=app/lib/http.ts
import { RequestError, type RequestFn, type RequestOptions } from '@lh199.123/vue-schema-admin/pages'

/**
 * 发请求并校验返回。
 * - 服务端在错误体里带了面向用户的 message 时，用它替换框架的默认文案；分类、状态码与字段错误原样保留，
 *   框架仍按分类处理（例如 409 仍是版本冲突）。
 * - 返回的形状不对时按「协议异常」处理，不当作空数据。
 */
export async function call<T>(client: RequestFn, options: RequestOptions, parse: (body: unknown) => T | null): Promise<T> {
  let body: unknown
  try {
    body = await client<unknown>(options)
  } catch (error) {
    if (!(error instanceof RequestError)) throw error
    const message = isRecord(error.detail) && typeof error.detail['message'] === 'string' ? error.detail['message'] : ''
    if (message === '') throw error
    throw new RequestError({
      kind: error.kind,
      status: error.status,
      requestId: error.requestId,
      operation: error.operation,
      retryable: error.retryable,
      retryAfterMs: error.retryAfterMs,
      fields: error.fields,
      detail: error.detail,
      message,
    })
  }
  const parsed = parse(body)
  if (parsed === null) throw new RequestError({ kind: 'protocol', requestId: '', operation: options.operation ?? null })
  return parsed
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 工作区随每个请求显式带上，服务端据此判定身份是否属于该工作区。 */
export function workspaceHeaders(workspace: string | null): Record<string, string> {
  return workspace === null ? {} : { 'x-vsa-workspace': workspace }
}
```

然后是提供器本身：

```ts file=app/api/supplier.ts
import type { DataProvider, ListQuery, ProviderContext, RequestOptions, UpdateContext, WriteContext } from '@lh199.123/vue-schema-admin/pages'
import { call, workspaceHeaders } from '../lib/http.ts'

/** 接口传输的记录。金额是最小单位的整数（分）。 */
export interface Supplier {
  readonly id: string
  readonly version: number
  readonly name: string
  /** 项目覆盖里可以移除联系方式，记录里可能没有这两个字段。 */
  readonly contact?: string
  readonly phone?: string
  readonly region: string
  readonly city: string
  readonly level: number
  readonly annualAmount: number
  readonly status: 'active' | 'inactive'
  readonly noteCount: number
  readonly createdAt: string
}

type Params = NonNullable<RequestOptions['query']>

const supplierUrl = (id: string): string => `suppliers/${encodeURIComponent(id)}`

/** 区间条件 → { from, to }，缺的一端为 null。 */
function bounds(value: unknown): { from: string | number | null; to: string | number | null } {
  if (typeof value !== 'object' || value === null) return { from: null, to: null }
  const { from, to } = value as { from?: unknown; to?: unknown }
  const side = (v: unknown): string | number | null => (typeof v === 'string' || typeof v === 'number' ? v : null)
  return { from: side(from), to: side(to) }
}

/** 框架的列表查询 → 接口的查询参数。 */
function toParams(query: ListQuery): Params {
  const params: Record<string, string | number> = { page: query.page, pageSize: query.pageSize }
  if (query.sort.length > 0) params.sort = query.sort.map((rule) => `${rule.field}.${rule.dir}`).join(',')
  for (const { field, op, value } of query.filters) {
    if (field === 'name' && op === 'contains') params.keyword = String(value)
    else if (field === 'contact' && op === 'contains') params.contact = String(value)
    else if (field === 'status' && op === 'in' && Array.isArray(value)) params.status = value.join(',')
    else if ((field === 'region' || field === 'city' || field === 'level') && op === 'eq') params[field] = String(value)
    else if (field === 'annualAmount' && op === 'between') {
      const { from, to } = bounds(value)
      if (from !== null) params.minAmount = from
      if (to !== null) params.maxAmount = to
    } else if (field === 'createdAt' && op === 'between') {
      // 日期条件是业务时区下的左闭右开区间，带偏移的 ISO 文本
      const { from, to } = bounds(value)
      if (from !== null) params.createdFrom = from
      if (to !== null) params.createdTo = to
    }
  }
  return params
}

/** 接口返回的 JSON 在这里逐项校验后再交给页面：形状不对按协议异常处理。 */
function recordOf(value: unknown): Supplier | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (!['id', 'name', 'region', 'city', 'createdAt'].every((key) => typeof v[key] === 'string')) return null
  // 可以不填的字段：出现时必须是文本
  if (['contact', 'phone', 'settlement'].some((key) => v[key] !== undefined && typeof v[key] !== 'string')) return null
  if (!['version', 'level', 'annualAmount', 'noteCount'].every((key) => typeof v[key] === 'number')) return null
  if (v['status'] !== 'active' && v['status'] !== 'inactive') return null
  return v as unknown as Supplier
}

function listOf(value: unknown): { rows: Supplier[]; total: number } | null {
  const data = (value as { data?: unknown } | null)?.data as { items?: unknown; total?: unknown } | undefined
  if (typeof data !== 'object' || data === null || !Array.isArray(data.items) || typeof data.total !== 'number') return null
  const rows: Supplier[] = []
  for (const item of data.items) {
    const row = recordOf(item)
    if (row === null) return null
    rows.push(row)
  }
  return { rows, total: data.total }
}

async function readOne(id: string, ctx: ProviderContext): Promise<Supplier> {
  return call(ctx.request, { url: supplierUrl(id), headers: workspaceHeaders(ctx.workspace), signal: ctx.signal }, recordOf)
}

/** 模型里的「停用」「启用」都要带上最新版本，由服务端判断是否冲突。 */
async function setStatus(id: string, status: 'active' | 'inactive', ctx: WriteContext): Promise<unknown> {
  const { version } = await readOne(id, ctx)
  return call(ctx.request, { method: 'POST', url: `${supplierUrl(id)}/status`, body: { status, version }, headers: workspaceHeaders(ctx.workspace), operation: ctx.operation }, recordOf)
}

export default {
  async list(query: ListQuery, ctx: ProviderContext) {
    return call(ctx.request, { url: 'suppliers', query: toParams(query), headers: workspaceHeaders(ctx.workspace), signal: ctx.signal }, listOf)
  },

  /** 框架用 version 做编辑与动作的乐观并发：打开时读到的版本随写入带回服务端。 */
  async getOne(id: string, ctx: ProviderContext) {
    const record = await readOne(id, ctx)
    return { record, version: String(record.version) }
  },

  /** 新建：values 只含可写字段；接口返回 201 与编号，这里不需要返回。 */
  async create(values: Readonly<Record<string, unknown>>, ctx: WriteContext) {
    await call(ctx.request, { method: 'POST', url: 'suppliers', body: values, headers: workspaceHeaders(ctx.workspace), operation: ctx.operation }, (body) => body ?? {})
  },

  /** 更新：patch 只含改过的字段。没有读到版本时不能保存，避免覆盖别人的修改。 */
  async update(id: string, patch: Readonly<Record<string, unknown>>, ctx: UpdateContext) {
    if (ctx.version === null) throw new Error('没有读到这条记录的版本，请关闭后重新打开再保存')
    await call(
      ctx.request,
      { method: 'PATCH', url: supplierUrl(id), body: { ...patch, version: Number(ctx.version) }, headers: workspaceHeaders(ctx.workspace), operation: ctx.operation },
      recordOf,
    )
  },

  /** 删除：接口返回 204，没有正文。 */
  async remove(id: string, ctx: WriteContext) {
    await call(ctx.request, { method: 'DELETE', url: supplierUrl(id), headers: workspaceHeaders(ctx.workspace), operation: ctx.operation }, (body) => (body === undefined ? {} : null))
  },

  /** 模型里声明的其他动作。批量动作（启用）由框架逐条调用。 */
  actions: {
    async deactivate(id: string, ctx: WriteContext) {
      return setStatus(id, 'inactive', ctx)
    },
    async activate(id: string, ctx: WriteContext) {
      return setStatus(id, 'active', ctx)
    },
  },

  /** 城市的候选按地区加载；框架按依赖值分键缓存，地区连续变化时只显示最后一次的结果。 */
  options: {
    async city(deps: Readonly<Record<string, unknown>>, ctx: ProviderContext) {
      const region = String(deps['region'] ?? '')
      return call(ctx.request, { url: 'cities', query: { region }, headers: workspaceHeaders(ctx.workspace), signal: ctx.signal }, (body) => {
        const data = (body as { data?: unknown } | null)?.data
        return Array.isArray(data) && data.every((o) => typeof o === 'object' && o !== null && typeof o.value === 'string') ? (data as { value: string; label: string }[]) : null
      })
    },
  },
} satisfies DataProvider<Supplier>
```

## 几种常见后端的写法

### offset / limit 分页

```ts
async list({ page, pageSize }, ctx) {
  const body = await ctx.request<{ payload: { items: Customer[]; count: number } }>({
    url: 'customers',
    query: { offset: (page - 1) * pageSize, limit: pageSize },
    signal: ctx.signal,
  })
  return { rows: body.payload.items, total: body.payload.count }
}
```

### 只有游标、没有总数

```ts
async list({ pageSize, cursor }, ctx) {
  const body = await ctx.request<{ items: Supplier[]; next?: string }>({ url: 'suppliers', query: { limit: pageSize, after: cursor ?? undefined }, signal: ctx.signal })
  return { rows: body.items, total: null, next: body.next ?? null }
}
```

写了 `next` 键就是游标模式：页码不写进地址栏，列表不显示总页数，也不提供跳页。

### 版本冲突

`update` 在版本不一致时让请求以 `409` 或 `412` 失败即可，框架的请求客户端会把它归为 `conflict`，保留草稿并重新读取最新记录，逐字段提示“原值 → 服务端最新值”，用户可以选择“基于版本 N 保存”。不需要在提供器里处理冲突。

### 字段错误

后端返回 `400` 或 `422` 且带有 `fields: [{ path, message }]` 时，框架把错误定位到同名的表单字段；找不到对应字段时显示在抽屉顶部的汇总里。

## 使用宿主自己的请求客户端

已有系统通常有自己的请求封装（拦截器、重试、登录跳转）。把它通过 `createAdminApp({ request })` 传入后，提供器里的 `ctx.request` 就是宿主的客户端，框架不再创建自己的：

```ts
// 类型：<T>(options: RequestOptions) => Promise<T>
// options 有 url、method、query、body、headers、signal、operation、timeout
```

宿主客户端需要把 `signal` 传给底层请求，并在失败时抛出带 `status` 的错误（或框架的 `RequestError`）；框架用 `classifyError` 按状态码分类。这时登录续期与登录过期的提示由宿主负责。完整示例见[嵌入已有 Vue 系统](embed.md)。

## 写入中断与重新核实

批量任务按启动时的工作区、资源和会话代次调度。切区、换号、卸载后停止派发剩余项。已发出的请求由原业务服务处理，切换不会撤销服务器上已经成功的写入。

宿主应将无法确认的写入映射为携带原操作标识的 `unknown-result`。框架对 `timeout`、`network` 和被中止的写入也按结果未知处理。明确失败的记录可以单独重试。结果未知的记录分别保留编号与操作标识，不进入失败重试。刷新页面数据不能证明操作是否落库。先核对业务回执，再点击“确认核实”解除当前页面的限制。宿主需自行保存跨页面的操作历史和提供服务端幂等校验。

编辑断网后重新读取记录，只在最新数据上叠加原始提交差异。双方改动同一个字段时，必须核对冲突后再明确选择基于新版本保存，或取消并放弃草稿。
