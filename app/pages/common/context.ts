import type { Component, InjectionKey } from 'vue'
import type { AppConfig } from '../../../core/config'
import type { CompiledModel, CompiledResource } from '../../../core/types'
import type { DataProvider, ProviderContext } from '../provider'
import type { ControlRegistry } from '../widgets/controls/registry'
import type { SessionStore } from '../store/session'
import type { Notifier } from './notify'
import type { QueryClient } from './query'
import type { RequestFn } from './request'

/** 一个 createAdminApp 实例的私有上下文，通过 provide/inject 传递，不使用模块级单例。 */
export interface AdminContext {
  readonly appId: string
  readonly config: AppConfig
  readonly model: CompiledModel
  readonly providers: ReadonlyMap<string, DataProvider>
  readonly session: SessionStore
  readonly queries: QueryClient
  readonly request: RequestFn
  readonly notifier: Notifier
  /** 嵌入模式：只渲染内容区，不渲染导航栏（ui-design §10）。 */
  readonly embedded: boolean
  /** 控件注册表：内置控件 + 业务注册的自定义控件。 */
  readonly controls: ControlRegistry
  /** 自定义页面：模型 page 键 → 组件。 */
  readonly pages: ReadonlyMap<string, Component>
  /** 动作面板与详情侧列：面板键 → 组件。 */
  readonly panels: ReadonlyMap<string, Component>
}

export const ADMIN_CONTEXT: InjectionKey<AdminContext> = Symbol('vsa-admin-context')

/** 生成请求或实例标识。优先使用浏览器的 randomUUID。 */
export function createId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14)
  return `${prefix}_${random}`
}

/** 取资源定义。路由由模型生成，找不到只可能是接线错误。 */
export function findResource(admin: AdminContext, resourceId: string): CompiledResource {
  const found = admin.model.resources.find((item) => item.id === resourceId)
  if (!found) throw new Error(`[vsa] 未知资源 "${resourceId}"`)
  return found
}

/** 取资源的数据提供器：模型的 provider 键对应的 app/api/<键>.ts。 */
export function findProvider(admin: AdminContext, resource: CompiledResource): DataProvider {
  const found = admin.providers.get(resource.provider)
  if (!found) throw new Error(`[vsa] 资源 "${resource.id}" 缺少数据提供器 "${resource.provider}"`)
  return found
}

/**
 * 交给数据提供器的只读上下文：带当前工作区与会话代次；每次调用生成一个新的请求标识。
 * 页面、面板、列表与抽屉都从这里组装，新增上下文字段时只改这一处。
 */
export function providerContext(admin: AdminContext, signal: AbortSignal): ProviderContext {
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
