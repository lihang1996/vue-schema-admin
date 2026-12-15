import { onScopeDispose, shallowRef } from 'vue'

export interface ConfirmRequest {
  readonly title: string
  readonly message: string
  /** 确认按钮写明结果，例如「确认删除 3 项」。 */
  readonly confirmLabel: string
  readonly cancelLabel?: string
  readonly danger?: boolean
}

interface Pending extends ConfirmRequest {
  readonly resolve: (ok: boolean) => void
}

/**
 * 页面内的确认框：ask 返回 Promise，确认为 true、取消或关闭为 false。取消是正常结束，不报错。
 * 同一时间只有一个确认框；作用域销毁时未答复的确认按取消处理。
 */
export function useConfirm() {
  const pending = shallowRef<Pending | null>(null)

  function answer(ok: boolean): void {
    const current = pending.value
    pending.value = null
    current?.resolve(ok)
  }

  function ask(request: ConfirmRequest): Promise<boolean> {
    answer(false)
    return new Promise((resolve) => (pending.value = { ...request, resolve }))
  }

  onScopeDispose(() => answer(false))
  return { pending, ask, answer }
}

export type Confirm = ReturnType<typeof useConfirm>
