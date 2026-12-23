import { createId, providerContext, type AdminContext } from '../../../common/context'
import { classifyError, RequestError } from '../../../common/request'
import type { Receipt, WriteContext } from '../../../provider'

/**
 * 写入上下文：读取上下文再加一个操作标识。写入不随页面离开而取消（取消会让结果变成未知），
 * 超时由请求客户端负责。
 */
export function writeContext(admin: AdminContext): WriteContext {
  return { ...providerContext(admin, new AbortController().signal), operation: createId('op') }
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

// 宿主客户端未将断网、超时或中止统一转换为 unknown-result 时也不能当作明确失败。
export function writeFailureKind(error: unknown): string {
  const kind = kindOf(error)
  return ['network', 'timeout', 'canceled'].includes(kind) ? 'unknown-result' : kind
}

export function requestIdOf(error: unknown, fallback: string): string {
  const id = (error as { requestId?: unknown } | null)?.requestId
  return typeof id === 'string' && id !== '' ? id : fallback
}
