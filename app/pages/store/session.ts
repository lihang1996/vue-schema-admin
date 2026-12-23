/**
 * 会话与工作区状态（technical-design §5.4、§5.5）。每个实例一份，不使用模块级单例。
 *
 * 会话代次（generation）在换账号、登录过期、切换工作区时递增，并进入每个查询键：
 * 旧代次的请求被取消、缓存被丢弃，迟到的响应写不进新界面。
 */
import { shallowReactive } from 'vue'
import { canFrom, type Can } from '../../../core/access'
import { assertSessionInfo, type SessionInfo, type SessionSource, type WorkspaceInfo } from '../common/auth'
import type { QueryClient } from '../common/query'

export type SessionStatus = 'pending' | 'ready' | 'anonymous' | 'expired' | 'error'

export interface SwitchState {
  readonly from: WorkspaceInfo | null
  readonly target: WorkspaceInfo
  readonly phase: 'running' | 'failed'
  readonly error: unknown
}

export interface SessionState {
  status: SessionStatus
  user: SessionInfo['user'] | null
  /** null 表示宿主没有接入身份：不做前端权限裁剪。 */
  abilities: ReadonlySet<string> | null
  workspace: WorkspaceInfo | null
  workspaces: readonly WorkspaceInfo[]
  generation: number
  switching: SwitchState | null
  error: unknown
}

/** 离开当前上下文前的确认（例如表单有未保存的更改）；返回 false 表示用户取消。 */
export type LeaveGuard = () => boolean | Promise<boolean>

export interface SessionStore {
  readonly state: Readonly<SessionState>
  /** 读取 state，因此在模板与 computed 中是响应式的。 */
  readonly can: Can
  /** 身份已就绪且没有切换中：可以请求数据。 */
  readonly active: boolean
  /** 查询键的分区前缀：[实例, 工作区, 会话代次]。 */
  partition(): readonly [string, string, number]
  start(): Promise<void>
  /** 重新读取会话，例如宿主完成登录或换账号后。账号或代次变化时丢弃旧缓存。 */
  reload(): Promise<void>
  /** 续期失败：转为登录过期，丢弃本实例全部缓存。 */
  expire(): void
  login(): void
  switchWorkspace(id: string): Promise<'switched' | 'canceled' | 'failed'>
  /** 切换失败后重试（不再询问未保存更改）。 */
  retrySwitch(): Promise<'switched' | 'canceled' | 'failed'>
  /** 切换失败后退回原工作区。 */
  revertSwitch(): void
  /** 嵌入宿主在路由切换或手动退出前调用。 */
  confirmLeave(): Promise<boolean>
  guard(fn: LeaveGuard): () => void
  dispose(): void
}

export function createSessionStore(input: { appId: string; source: SessionSource | null; queries: QueryClient }): SessionStore {
  const { appId, source, queries } = input
  const state = shallowReactive<SessionState>({
    status: source ? 'pending' : 'ready',
    user: null,
    abilities: null,
    workspace: null,
    workspaces: [],
    generation: 1,
    switching: null,
    error: null,
  })
  const guards = new Set<LeaveGuard>()
  let controller: AbortController | null = null
  let disposed = false

  const dropAll = () => queries.remove([appId])
  const dropWorkspace = (workspace: WorkspaceInfo | null) => queries.remove([appId, workspace?.id ?? '-'])

  function apply(info: SessionInfo): void {
    const workspaces = info.workspaces ?? []
    state.user = info.user
    state.abilities = new Set(info.abilities)
    state.workspaces = workspaces
    state.workspace = workspaces.find((w) => w.id === info.workspace) ?? (info.workspace ? { id: info.workspace, label: info.workspace } : null)
  }

  function fresh(): AbortSignal {
    controller?.abort()
    controller = new AbortController()
    return controller.signal
  }

  async function load(): Promise<void> {
    if (!source || disposed) return
    const signal = fresh()
    const previousUser = state.user?.id ?? null
    state.status = 'pending'
    state.error = null
    try {
      const info = await source.load({ signal })
      if (signal.aborted) return
      if (info === null) {
        state.user = null
        state.abilities = new Set()
        state.status = 'anonymous'
        return
      }
      assertSessionInfo(info, 'load')
      if (previousUser !== null) {
        // A02：换账号（或重新登录）后，旧账号的缓存不能出现在新账号的界面上。
        dropAll()
        state.generation += 1
      }
      apply(info)
      state.status = 'ready'
    } catch (error) {
      if (signal.aborted) return
      state.error = error
      state.status = 'error'
      console.error('[vsa] 读取会话失败', error)
    }
  }

  async function confirmLeave(): Promise<boolean> {
    for (const guard of guards) if (!(await guard())) return false
    return true
  }

  async function runSwitch(target: WorkspaceInfo, from: WorkspaceInfo | null): Promise<'switched' | 'failed'> {
    // 2. 暂停新操作
    state.switching = { from, target, phase: 'running', error: null }
    // 3. 递增代次，取消旧查询并丢弃仅属于旧工作区的缓存
    state.generation += 1
    dropWorkspace(from)
    const signal = fresh()
    try {
      // 4. 宿主确认新工作区资格，返回能力
      const info = source?.switchWorkspace ? await source.switchWorkspace(target.id, { signal }) : null
      if (signal.aborted) return 'failed'
      if (info) {
        assertSessionInfo(info, 'switchWorkspace')
        apply({ ...info, workspace: info.workspace ?? target.id, workspaces: info.workspaces ?? state.workspaces })
      } else {
        state.workspace = target
      }
      // 5. 页面按新能力重新生成（菜单、路由守卫与视图读取 state，自动更新）
      state.switching = null
      return 'switched'
    } catch (error) {
      if (signal.aborted) return 'failed'
      // 6. 失败给出明确状态，提供重试或退回
      state.switching = { from, target, phase: 'failed', error }
      console.error(`[vsa] 切换到工作区「${target.label}」失败`, error)
      return 'failed'
    }
  }

  const can: Can = (ability) => {
    const abilities = state.abilities
    if (abilities === null) return true
    return canFrom(abilities)(ability)
  }

  return {
    state,
    can,
    get active() {
      return !disposed && state.status === 'ready' && state.switching === null
    },
    partition: () => [appId, state.workspace?.id ?? '-', state.generation] as const,
    start: load,
    reload: load,
    expire() {
      if (!source || state.status === 'expired') return
      controller?.abort()
      dropAll()
      state.generation += 1
      state.status = 'expired'
    },
    login() {
      source?.login?.()
    },
    async switchWorkspace(id) {
      const target = state.workspaces.find((w) => w.id === id)
      if (!target) throw new Error(`[vsa] 没有工作区 "${id}"`)
      if (state.status !== 'ready' || state.switching?.phase === 'running') return 'canceled'
      if (state.workspace?.id === id) return 'switched'
      // 1. 检查未保存更改；取消则保留原工作区的全部状态
      if (!(await confirmLeave())) return 'canceled'
      return runSwitch(target, state.workspace)
    },
    async retrySwitch() {
      const failed = state.switching
      if (failed?.phase !== 'failed') return 'canceled'
      return runSwitch(failed.target, failed.from)
    },
    revertSwitch() {
      const failed = state.switching
      if (failed?.phase !== 'failed') return
      state.generation += 1
      state.workspace = failed.from
      state.switching = null
    },
    confirmLeave,
    guard(fn) {
      guards.add(fn)
      return () => guards.delete(fn)
    },
    dispose() {
      disposed = true
      controller?.abort()
      guards.clear()
    },
  }
}
