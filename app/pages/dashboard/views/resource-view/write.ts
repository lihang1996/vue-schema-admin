import { createId, type AdminContext } from '../../../common/context'
import { classifyError, RequestError } from '../../../common/request'
import type { Receipt, WriteContext } from '../../../provider'

/**
 * 写入上下文：每次写入一个新的操作标识。写入不随页面离开而取消（取消会让结果变成未知），
 * 超时由请求客户端负责。
 */
export function writeContext(admin: AdminContext): WriteContext {
  const [, , generation] = admin.session.partition()
  return {
    appId: admin.appId,
    workspace: admin.session.state.workspace?.id ?? null,
    generation,
    request: admin.request,
    locale: admin.config.locale,
    timeZone: admin.config.timeZone,
    signal: new AbortController().signal,
    requestId: createId('req'),
    operation: createId('op'),
  }
}

export function receiptOf(ctx: WriteContext): Receipt {
  return { operation: ctx.operation, requestId: ctx.requestId, at: new Date().toISOString() }
}

/** 面向用户的错误文字；不展示服务端原始报错。 */
export function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message
  if (error instanceof Error && error.message) return error.message
  return '操作失败，请重试'
}

export function kindOf(error: unknown): string {
  return error instanceof RequestError ? error.kind : classifyError(error)
}

export function requestIdOf(error: unknown, fallback: string): string {
  return error instanceof RequestError ? error.requestId : fallback
}
