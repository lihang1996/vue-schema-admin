import type { InjectionKey } from 'vue'
import type { AppConfig } from '../../../core/config'
import type { CompiledModel } from '../../../core/types'
import type { DataProvider } from '../provider'

/** 一个 createAdminApp 实例的私有上下文，通过 provide/inject 传递，不使用模块级单例。 */
export interface AdminContext {
  readonly appId: string
  readonly config: AppConfig
  readonly model: CompiledModel
  readonly providers: ReadonlyMap<string, DataProvider>
}

export const ADMIN_CONTEXT: InjectionKey<AdminContext> = Symbol('vsa-admin-context')

/** 生成请求或实例标识。优先使用浏览器的 randomUUID。 */
export function createId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14)
  return `${prefix}_${random}`
}
