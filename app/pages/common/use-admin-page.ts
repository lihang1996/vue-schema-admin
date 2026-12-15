import { computed, inject, type ComputedRef, type InjectionKey } from 'vue'
import { applyAccess, type AccessPlan } from '../../../core/access'
import type { AppConfig } from '../../../core/config'
import type { CompiledResource } from '../../../core/types'
import type { DataProvider, ProviderContext } from '../provider'
import type { SessionStore } from '../store/session'
import { ADMIN_CONTEXT, createId } from './context'
import type { QueryKey } from './query'
import type { RequestFn } from './request'
import { useQuery, type UseQuery } from './use-query'

/** 自定义页面所属的资源 id，由页面容器提供。 */
export const PAGE_RESOURCE: InjectionKey<string> = Symbol('vsa-page-resource')

export interface AdminPage<T = Record<string, unknown>> {
  readonly resource: CompiledResource
  /** 按当前身份裁剪后的可见列、可写字段与动作，随切区与换号更新。 */
  readonly access: ComputedRef<AccessPlan>
  readonly provider: DataProvider<T>
  readonly session: SessionStore
  readonly config: AppConfig
  readonly request: RequestFn
  /**
   * 本页的查询键：前缀是 [实例, 工作区, 会话代次, 资源]。切区、换号后自动换分区，旧结果写不进新界面；
   * 默认资源页的失效（保存、删除后）也会让这里的查询重新读取。
   */
  key(...parts: readonly unknown[]): QueryKey
  /** 读数据：页面卸载、键变化时取消在途请求；身份就绪前不发请求。 */
  useQuery<R>(parts: () => readonly unknown[], fn: (ctx: ProviderContext) => Promise<R>): UseQuery<R>
  /** 写入后让本资源的所有查询重新读取。 */
  invalidate(): void
  notify(text: string, tone?: 'success' | 'warning' | 'danger'): void
}

/**
 * 自定义页面（模型里写 page）用它拿到资源、数据提供器与身份，不需要自己接请求客户端。
 *
 * @example
 * // app/pages/stock-board.vue
 * const page = useAdminPage<Product>()
 * const low = page.useQuery(() => ['low-stock'], (ctx) => page.provider.list({ page: 1, pageSize: 50, filters: [], sort: [], cursor: null }, ctx))
 */
export function useAdminPage<T = Record<string, unknown>>(): AdminPage<T> {
  const admin = inject(ADMIN_CONTEXT, null)
  const resourceId = inject(PAGE_RESOURCE, null)
  if (!admin || resourceId === null) throw new Error('[vsa] useAdminPage 只能在模型 page 指向的自定义页面（及其子组件）中调用')
  const resource = admin.model.resources.find((r) => r.id === resourceId)
  if (!resource) throw new Error(`[vsa] 未知资源 "${resourceId}"`)
  const provider = admin.providers.get(resource.provider) as DataProvider<T> | undefined
  if (!provider) throw new Error(`[vsa] 资源 "${resourceId}" 缺少数据提供器 "${resource.provider}"`)
  const { session } = admin
  const key = (...parts: readonly unknown[]): QueryKey => [...session.partition(), resource.id, ...parts]
  const access = computed(() => applyAccess(resource, session.can))
  return {
    resource,
    access,
    provider,
    session,
    config: admin.config,
    request: admin.request,
    key,
    useQuery: (parts, fn) =>
      useQuery(
        admin.queries,
        () => key(...parts()),
        ({ signal }) => {
          const [, , generation] = session.partition()
          return fn({
            appId: admin.appId,
            workspace: session.state.workspace?.id ?? null,
            generation,
            request: admin.request,
            locale: admin.config.locale,
            timeZone: admin.config.timeZone,
            signal,
            requestId: createId('req'),
          })
        },
        () => session.active,
      ),
    invalidate: () => admin.queries.invalidate(key()),
    notify: (text, tone = 'success') => void admin.notifier.info(text, tone),
  }
}
