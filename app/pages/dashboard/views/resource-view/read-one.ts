import type { DataProvider, ProviderContext, RecordResult } from '../../../provider'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 读一条记录：详情页、编辑抽屉与动作面板共用同一套校验。
 * 返回值带版本时会原样交给页面；提供器返回的形状不对时按协议异常处理，不当作空记录。
 * 请求标识挂在抛出的错误上（RequestError 用它自己的），失败提示据此显示“请求 xxx”。
 */
export async function readOne(provider: DataProvider, providerKey: string, id: string, ctx: ProviderContext): Promise<RecordResult<Record<string, unknown>>> {
  const getOne = provider.getOne
  if (!getOne) throw Object.assign(new Error(`数据提供器 ${providerKey} 没有实现 getOne`), { retryable: false })
  try {
    const result: unknown = await getOne.call(provider, id, ctx)
    if (!isRecord(result) || !isRecord(result.record)) throw Object.assign(new Error(`数据提供器 ${providerKey} 的 getOne 必须返回 { record, version? }`), { retryable: false })
    const version = result.version
    return version === undefined ? { record: result.record } : { record: result.record, version: version as string | null }
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error))
    if (typeof (failure as { requestId?: unknown }).requestId !== 'string') Object.assign(failure, { requestId: ctx.requestId })
    throw failure
  }
}
