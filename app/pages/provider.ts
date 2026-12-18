/**
 * 数据提供器契约（浏览器侧，technical-design §10.1）。业务在 app/api/<provider>.ts 中默认导出一个实现。
 *
 * 只有 list 必须实现；实现了 getOne + update 才出现「编辑」，实现了 create 才出现「新建」，
 * remove 与 actions 由模型中声明的动作调用。
 */
import type { Condition, SortSpec } from '../../core/query'
import type { EnumOption } from '../../core/types'
import type { RequestFn } from './common/request'

export type { Condition, SortSpec }

export interface ListQuery {
  /**
   * 发起请求的视图 id，默认视图为 main。多个视图共用一个 provider 时，视图的默认条件
   * （如「低库存且启用」）由 provider 按它映射成服务端参数。自定义页面直接调用时可以不写。
   */
  readonly view?: string
  /** 从 1 开始的页码。游标模式下仍递增，仅用于显示。 */
  readonly page: number
  readonly pageSize: number
  /** 已应用的筛选条件，条件之间为「且」。 */
  readonly filters: readonly Condition[]
  /** 有序排序；末尾总有主键升序，保证分页稳定。 */
  readonly sort: readonly SortSpec[]
  /** 游标模式：取下一页用的游标，第一页为 null。页码模式下恒为 null。 */
  readonly cursor: string | null
}

export interface ListResult<T> {
  readonly rows: readonly T[]
  /** 服务端不提供总数时为 null，列表降级为上一页 / 下一页，不显示总页数。 */
  readonly total: number | null
  /**
   * 游标模式：下一页的游标，没有下一页时为 null。写了这个键（哪怕是 null）就进入游标模式，
   * 页码不再写进地址栏，也不提供跳页。
   */
  readonly next?: string | null
}

/** 只读上下文。凭证不在这里，由请求客户端在发送时附加。 */
export interface ProviderContext {
  readonly appId: string
  /** 当前工作区 id；未接入工作区时为 null。数据范围由服务端按真实身份落实。 */
  readonly workspace: string | null
  /** 会话代次：换账号、登录过期、切换工作区时递增。 */
  readonly generation: number
  /**
   * 实例的请求客户端：附加凭证与请求标识、超时、错误分类、401 共享续期。
   * 宿主传入自己的客户端时就是宿主的客户端。
   */
  readonly request: RequestFn
  readonly locale: string
  readonly timeZone: string
  /** 页面离开或发起新查询时取消；把它传给 fetch。 */
  readonly signal: AbortSignal
  /** 本次请求的追踪标识，建议放进请求头 x-request-id。 */
  readonly requestId: string
}

/**
 * @example
 * // app/api/product.ts
 * import type { DataProvider } from '@lh199.123/vue-schema-admin/pages'
 *
 * export default {
 *   async list({ page, pageSize }, { request, signal }) {
 *     const body = await request<{ items: Product[]; total: number }>({ url: 'v1/products', query: { page, pageSize }, signal })
 *     return { rows: body.items, total: body.total }
 *   },
 * } satisfies DataProvider<Product>
 */
export interface DataProvider<T = Record<string, unknown>> {
  list(query: ListQuery, ctx: ProviderContext): Promise<ListResult<T>>
  /** 读一条记录与版本；编辑前调用。 */
  getOne?(id: string, ctx: ProviderContext): Promise<RecordResult<T>>
  /** 新建：values 只含可写且已填写的字段。可以返回 { id, record }，也可以不返回（例如接口回 204）。 */
  create?(values: Readonly<Record<string, unknown>>, ctx: WriteContext): Promise<unknown>
  /**
   * 更新：patch 只含相对打开时有变化的可写字段。版本不一致时抛出 409 / 412（RequestError kind 'conflict'），
   * 框架保留草稿并展示服务端新值。
   */
  update?(id: string, patch: Readonly<Record<string, unknown>>, ctx: UpdateContext): Promise<unknown>
  /** 删除；接口返回 204 时直接返回即可，框架生成回执。 */
  remove?(id: string, ctx: WriteContext): Promise<void>
  /** 模型中声明的其他动作的执行器，键为动作 id；批量动作逐条调用。 */
  readonly actions?: Readonly<Record<string, (id: string, ctx: WriteContext) => Promise<unknown>>>
  /**
   * 远程候选值，键为 source: 'provider' 的枚举字段 id；deps 为该字段 form.dependsOn 的当前值。
   * 依赖变化时旧请求被取消，迟到的结果被丢弃。
   */
  readonly options?: Readonly<Record<string, (deps: Readonly<Record<string, unknown>>, ctx: ProviderContext) => Promise<readonly EnumOption[]>>>
}

export interface RecordResult<T> {
  readonly record: T
  /** 记录版本；不提供时不做冲突检查。 */
  readonly version?: string | null
}

/** 写入上下文：每次写入有唯一的操作标识，超时或断网后用它向服务端核实结果，框架不会自动重放。 */
export interface WriteContext extends ProviderContext {
  readonly operation: string
}

export interface UpdateContext extends WriteContext {
  /** 打开编辑时的版本；provider 应随请求带上（如 If-Match），由服务端判断冲突。 */
  readonly version: string | null
}

/** 一次写入的回执：接口返回 204 时也有。 */
export interface Receipt {
  readonly operation: string
  readonly requestId: string
  /** 完成时间，ISO 文本。 */
  readonly at: string
}
