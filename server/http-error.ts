/** 统一错误体的字段错误：path 是字段路径（请求体字段直接写字段 id）。 */
export interface FieldIssue {
  readonly path: string
  readonly message: string
}

/**
 * 业务可预期的失败：抛出后框架按统一错误体 { code, message, fields?, latest?, requestId } 响应。
 *
 * @example
 * throw new HttpError(401, 'VSA_E_UNAUTHORIZED', '请先登录')
 * throw new HttpError(409, 'VSA_E_CONFLICT', '记录已被他人修改', { latest: current })
 */
export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: readonly FieldIssue[] | undefined
  readonly latest: unknown

  constructor(status: number, code: string, message: string, extra: { fields?: readonly FieldIssue[]; latest?: unknown } = {}) {
    super(message)
    this.name = 'HttpError'
    if (!Number.isInteger(status) || status < 400 || status > 599) throw new RangeError(`HttpError 的状态码必须是 400–599，收到 ${String(status)}`)
    this.status = status
    this.code = code
    this.fields = extra.fields
    this.latest = extra.latest
  }
}
