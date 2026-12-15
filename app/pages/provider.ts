/**
 * 数据提供器契约（浏览器侧）。业务在 app/api/<provider>.ts 中默认导出一个实现。
 *
 * 阶段 2 只开放 list；getOne、create、update、remove 随详情与表单在后续阶段加入。
 */

export interface ListQuery {
  /** 从 1 开始的页码。 */
  readonly page: number
  readonly pageSize: number
}

export interface ListResult<T> {
  readonly rows: readonly T[]
  /** 服务端不提供总数时为 null，列表降级为上一页 / 下一页。 */
  readonly total: number | null
}

/** 只读上下文。凭证不在这里，由宿主请求层在发送时附加。 */
export interface ProviderContext {
  readonly appId: string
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
 *   async list({ page, pageSize }, { signal, requestId }) {
 *     const res = await fetch(`/api/v1/products?page=${page}&pageSize=${pageSize}`, {
 *       signal,
 *       headers: { 'x-request-id': requestId },
 *     })
 *     const body = await res.json()
 *     return { rows: body.items, total: body.total }
 *   },
 * } satisfies DataProvider<Product>
 */
export interface DataProvider<T = Record<string, unknown>> {
  list(query: ListQuery, ctx: ProviderContext): Promise<ListResult<T>>
}
