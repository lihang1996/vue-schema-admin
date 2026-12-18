import { computed, inject, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import { applyAccess, type AccessPlan } from '../../../core/access'
import type { AppConfig } from '../../../core/config'
import type { CompiledResource } from '../../../core/types'
import { writeContext as createWriteContext } from '../dashboard/views/resource-view/write'
import type { DataProvider, ProviderContext, WriteContext } from '../provider'
import type { SessionStore } from '../store/session'
import { ADMIN_CONTEXT, createId, type AdminContext } from './context'
import type { QueryKey } from './query'
import type { RequestFn } from './request'
import { useQuery, type UseQuery } from './use-query'

/** 面板所在位置：动作对话框，或详情页侧列。 */
export interface PanelHost {
  readonly resourceId: string
  readonly recordId: string | null
  /** 当前记录与版本（由框架读取，与详情页、编辑抽屉共用缓存）。 */
  readonly record: Readonly<Ref<Readonly<Record<string, unknown>> | null>>
  readonly version: Readonly<Ref<string | null>>
  /** 动作对话框时为该动作；侧列时为 null。 */
  readonly action: { readonly id: string; readonly label: string } | null
  /** 写入完成：失效本资源查询、关闭对话框并给出带操作标识的提示。 */
  done(input: { message: string; operation?: string | null }): void
  close(): void
  /** 提交中：对话框不响应关闭。 */
  setBusy(busy: boolean): void
  /** 对话框底栏的挂载点（PanelFooter 传送到这里）；侧列为 null。 */
  readonly footer: Readonly<Ref<HTMLElement | null>>
}

export const PANEL_HOST: InjectionKey<PanelHost> = Symbol('vsa-panel-host')

export interface PanelContext<T = Record<string, unknown>> {
  readonly resource: CompiledResource
  readonly provider: DataProvider<T>
  readonly access: ComputedRef<AccessPlan>
  readonly session: SessionStore
  readonly config: AppConfig
  /** 实例的请求客户端（附加凭证、请求标识、超时与错误分类）。 */
  readonly request: RequestFn
  readonly recordId: string | null
  readonly record: ComputedRef<T | null>
  readonly version: ComputedRef<string | null>
  readonly action: { readonly id: string; readonly label: string } | null
  /** 读请求的上下文（随面板关闭、切区换号取消）。 */
  context(signal: AbortSignal): ProviderContext
  /**
   * 写入上下文：每次调用生成新的操作标识。写入不随面板关闭而取消；
   * 断网或超时后用同一个 operation 向服务端核实，框架不会自动重放。
   */
  writeContext(): WriteContext
  /** 本资源的查询键（带实例、工作区、会话代次前缀）。 */
  key(...parts: readonly unknown[]): QueryKey
  useQuery<R>(parts: () => readonly unknown[], fn: (ctx: ProviderContext) => Promise<R>): UseQuery<R>
  /** 让本资源的全部查询（列表、详情、计数）重新读取。 */
  invalidate(): void
  done(input: { message: string; operation?: string | null }): void
  close(): void
  setBusy(busy: boolean): void
  /** 页面提示；operation 显示在提示里，便于对账。 */
  notify(text: string, tone?: 'success' | 'warning' | 'danger', operation?: string | null): void
}

function readContext(admin: AdminContext, signal: AbortSignal): ProviderContext {
  const [, , generation] = admin.session.partition()
  return {
    appId: admin.appId,
    workspace: admin.session.state.workspace?.id ?? null,
    generation,
    request: admin.request,
    locale: admin.config.locale,
    timeZone: admin.config.timeZone,
    signal,
    requestId: createId('req'),
  }
}

/**
 * 动作面板与详情侧列里使用：拿到当前记录、provider、身份与写入上下文。
 *
 * @example
 * // app/panels/stock-adjust.vue
 * const panel = usePanel<Product>()
 * const ctx = panel.writeContext()
 * await panel.request({ method: 'POST', url: `products/${panel.recordId}/adjustments`, body, operation: ctx.operation })
 * panel.done({ message: '库存已调整为 9', operation: ctx.operation })
 */
export function usePanel<T = Record<string, unknown>>(): PanelContext<T> {
  const admin = inject(ADMIN_CONTEXT, null)
  const host = inject(PANEL_HOST, null)
  if (!admin || !host) throw new Error('[vsa] usePanel 只能在模型 panel / aside 指向的面板组件（及其子组件）中调用')
  const resource = admin.model.resources.find((r) => r.id === host.resourceId)
  if (!resource) throw new Error(`[vsa] 未知资源 "${host.resourceId}"`)
  const provider = admin.providers.get(resource.provider) as DataProvider<T> | undefined
  if (!provider) throw new Error(`[vsa] 资源 "${resource.id}" 缺少数据提供器 "${resource.provider}"`)
  const key = (...parts: readonly unknown[]): QueryKey => [...admin.session.partition(), resource.id, ...parts]
  return {
    resource,
    provider,
    access: computed(() => applyAccess(resource, admin.session.can)),
    session: admin.session,
    config: admin.config,
    request: admin.request,
    recordId: host.recordId,
    record: computed(() => host.record.value as T | null),
    version: computed(() => host.version.value),
    action: host.action,
    context: (signal) => readContext(admin, signal),
    writeContext: () => createWriteContext(admin),
    key,
    useQuery: (parts, fn) => useQuery(admin.queries, () => key(...parts()), ({ signal }) => fn(readContext(admin, signal)), () => admin.session.active),
    invalidate: () => admin.queries.invalidate(key()),
    done: (input) => host.done(input),
    close: () => host.close(),
    setBusy: (busy) => host.setBusy(busy),
    notify: (text, tone = 'success', operation = null) => void admin.notifier.info(text, tone, operation),
  }
}
