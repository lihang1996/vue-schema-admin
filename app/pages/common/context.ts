import type { Component, InjectionKey } from 'vue'
import type { AppConfig } from '../../../core/config'
import type { CompiledModel } from '../../../core/types'
import type { DataProvider } from '../provider'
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
