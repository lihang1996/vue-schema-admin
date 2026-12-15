/**
 * 实例内的提示队列：一次操作只出现一次反馈（ui-design §8 第 10 条），主动取消不提示。
 * 不使用全局单例：提示挂在实例根节点内，卸载即消失（ui-design §10）。
 */
import { classifyError } from './request'

export interface Notice {
  readonly id: number
  readonly tone: 'success' | 'warning' | 'danger'
  readonly text: string
  /** 请求标识，便于报障。 */
  readonly requestId: string | null
  /** 写入的操作标识：结果需要核实时据此查回执。 */
  readonly operation: string | null
}

export interface Notifier {
  readonly notices: readonly Notice[]
  /** 报告一个错误；已经提示过的同一错误对象、取消、与当前可见提示相同的文字都不会重复出现。返回是否新增了提示。 */
  error(error: unknown): boolean
  info(text: string, tone?: Notice['tone'], operation?: string | null): boolean
  dismiss(id: number): void
  subscribe(listener: (notices: readonly Notice[]) => void): () => void
  dispose(): void
}

export interface NotifierOptions {
  /** 由宿主负责的错误分类（例如宿主客户端自己处理登录过期），框架不再提示。 */
  readonly hostOwned?: readonly string[]
  /** 自动消失时间，默认 6 秒；0 表示不自动消失。 */
  readonly duration?: number
}

export function createNotifier(options: NotifierOptions = {}): Notifier {
  const duration = options.duration ?? 6000
  const seen = new WeakSet<object>()
  const listeners = new Set<(notices: readonly Notice[]) => void>()
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  let notices: readonly Notice[] = []
  let seq = 0

  const emit = () => {
    for (const listener of listeners) listener(notices)
  }

  function push(text: string, tone: Notice['tone'], requestId: string | null, operation: string | null = null): boolean {
    if (notices.some((n) => n.text === text)) return false
    seq += 1
    const id = seq
    notices = [...notices, { id, tone, text, requestId, operation }]
    if (duration > 0) timers.set(id, setTimeout(() => self.dismiss(id), duration))
    emit()
    return true
  }

  const self: Notifier = {
    get notices() {
      return notices
    },
    error(error) {
      if (typeof error === 'object' && error !== null) {
        if (seen.has(error)) return false
        seen.add(error)
      }
      const kind = classifyError(error)
      if (kind === 'canceled' || options.hostOwned?.includes(kind)) return false
      const text = error instanceof Error && error.name === 'RequestError' ? error.message : '操作失败，请重试'
      const requestId = typeof error === 'object' && error !== null && typeof (error as { requestId?: unknown }).requestId === 'string' ? (error as { requestId: string }).requestId : null
      return push(text, 'danger', requestId)
    },
    info(text, tone = 'success', operation = null) {
      return push(text, tone, null, operation)
    },
    dismiss(id) {
      const timer = timers.get(id)
      if (timer) clearTimeout(timer)
      timers.delete(id)
      const next = notices.filter((n) => n.id !== id)
      if (next.length === notices.length) return
      notices = next
      emit()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      listeners.clear()
      notices = []
    },
  }
  return self
}
