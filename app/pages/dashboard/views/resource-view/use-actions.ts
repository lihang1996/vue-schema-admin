/**
 * 动作执行链（technical-design §9.3）：身份复核 → 参数收集 → 必要确认 → 提交 → 处理结果 → 失效查询 → 焦点恢复。
 * - 单行动作锁定该行与该动作，重复点击只受理一次；
 * - 批量动作逐条执行，分开统计成功与失败，只允许重试失败项（D05）；
 * - 断网或超时的写入标记为「结果尚未确认」，绝不自动重放；
 * - 「保存成功、列表刷新失败」是两次结果，重试只读列表（F05）。
 */
import { computed, shallowRef, type ComputedRef } from 'vue'
import type { AccessPlan } from '../../../../../core/access'
import type { CompiledAction, CompiledResource } from '../../../../../core/types'
import type { AdminContext } from '../../../common/context'
import type { DataProvider } from '../../../provider'
import type { Confirm } from '../../../widgets/feedback/use-confirm'
import { kindOf, messageOf, receiptOf, writeContext } from './write'

/** create、edit、remove 是保留的动作 id：create / edit 打开表单，remove 调用 provider.remove。 */
export type BuiltinAction = 'create' | 'edit' | 'remove'

export interface ActionItem {
  readonly id: string
  readonly label: string
  readonly scope: 'row' | 'batch' | 'page'
  /** 不需要额外能力时为 null。 */
  readonly ability: string | null
  readonly confirm: string | null
  readonly danger: boolean
  /** 由业务面板承载的动作（参数、预览、提交都在面板里）。 */
  readonly panel: string | null
}

export interface BatchResult {
  readonly action: ActionItem
  readonly ok: number
  readonly failed: readonly { readonly id: string; readonly message: string }[]
}

export interface UnknownResult {
  readonly action: ActionItem
  readonly operation: string
  readonly ids: readonly string[]
}

const CONCURRENCY = 4

export function useActions(options: {
  admin: AdminContext
  resource: ComputedRef<CompiledResource>
  access: ComputedRef<AccessPlan>
  provider: ComputedRef<DataProvider>
  /** 当前视图的动作（已按能力裁剪）。 */
  viewActions: ComputedRef<readonly CompiledAction[]>
  scope: ComputedRef<readonly unknown[]>
  confirm: Confirm
  openCreate: () => void
  openEdit: (id: string) => void
  /** 打开动作面板；页面动作时 id 为 null。 */
  openPanel: (action: ActionItem & { panel: string }, id: string | null) => void
  titleOf: (id: string) => string
  /** 当前视图允许框架自动提供的动作（CompiledView.implicit）。 */
  implicit: ComputedRef<readonly string[]>
}) {
  const { admin, provider, access } = options
  const session = admin.session

  const declared = computed<ActionItem[]>(() => options.viewActions.value.map((a) => ({ ...a })))
  const canEdit = computed(() => typeof provider.value.getOne === 'function' && typeof provider.value.update === 'function' && access.value.edit.fields.length > 0)
  const canCreate = computed(() => typeof provider.value.create === 'function' && access.value.create.writable.length > 0)

  /**
   * 模型没有声明 create / edit 时，provider 实现了对应方法就自动提供（只受字段级权限与视图约束）。
   * 声明了就以声明为准：当前身份没有它的能力时，按钮不出现，也不会被自动补回来。
   */
  const all = computed<ActionItem[]>(() => {
    const items = [...declared.value]
    const has = (id: string) => options.resource.value.actions.some((a) => a.id === id) || !options.implicit.value.includes(id)
    if (!has('edit') && canEdit.value) items.unshift({ id: 'edit', label: '编辑', scope: 'row', ability: null, confirm: null, danger: false, panel: null })
    if (!has('create') && canCreate.value) items.unshift({ id: 'create', label: `新建${options.resource.value.label}`, scope: 'page', ability: null, confirm: null, danger: false, panel: null })
    return items.filter((a) => (a.id === 'edit' ? canEdit.value : a.id === 'create' ? canCreate.value : true))
  })
  const rowActions = computed(() => all.value.filter((a) => a.scope === 'row'))
  const batchActions = computed(() => all.value.filter((a) => a.scope === 'batch'))
  const pageActions = computed(() => all.value.filter((a) => a.scope === 'page'))

  const running = shallowRef<ReadonlySet<string>>(new Set())
  const batchResult = shallowRef<BatchResult | null>(null)
  const unknown = shallowRef<UnknownResult | null>(null)

  const lockKey = (action: ActionItem, id: string) => `${action.id}:${id}`
  const busyIds = computed(() => [...running.value].map((key) => key.slice(key.indexOf(':') + 1)))
  function lock(keys: string[], on: boolean): void {
    const next = new Set(running.value)
    for (const key of keys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    running.value = next
  }

  function executor(action: ActionItem): ((id: string) => Promise<string>) | null {
    const p = provider.value
    const fn = action.id === 'remove' ? p.remove?.bind(p) : p.actions?.[action.id]
    if (!fn) return null
    return async (id) => {
      const ctx = writeContext(admin)
      try {
        await fn(id, ctx)
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error(messageOf(error)), { operation: ctx.operation })
      }
      return receiptOf(ctx).operation
    }
  }

  function allowed(action: ActionItem): boolean {
    if (!session.active) return false
    if (action.ability !== null && !session.can(action.ability)) {
      admin.notifier.info(`没有「${action.label}」的权限（需要能力 ${action.ability}）`, 'warning')
      return false
    }
    return true
  }

  async function confirmed(action: ActionItem, ids: readonly string[]): Promise<boolean> {
    if (!action.confirm && !action.danger) return true
    const target = ids.length === 1 ? `「${options.titleOf(ids[0] ?? '')}」` : `选中的 ${ids.length} 项`
    return options.confirm.ask({
      title: `${action.label}${target}`,
      message: action.confirm ?? `确定要${action.label}${target}吗？`,
      confirmLabel: ids.length === 1 ? `确认${action.label}` : `确认${action.label} ${ids.length} 项`,
      danger: action.danger,
    })
  }

  async function settle(action: ActionItem, ids: readonly string[]): Promise<BatchResult & { operations: string[] }> {
    const found = executor(action)
    if (!found) throw new Error(`数据提供器 ${options.resource.value.provider} 没有实现动作「${action.id}」：在 actions 中提供 ${action.id}(id, ctx)`)
    const exec: (id: string) => Promise<string> = found
    const failed: { id: string; message: string }[] = []
    const operations: string[] = []
    let ok = 0
    const queue = [...ids]
    async function worker(): Promise<void> {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          operations.push(await exec(id))
          ok += 1
        } catch (error) {
          if (kindOf(error) === 'unknown-result') {
            unknown.value = { action, operation: (error as { operation?: string }).operation ?? '', ids: [...(unknown.value?.ids ?? []), id] }
            failed.push({ id, message: '结果尚未确认' })
          } else {
            failed.push({ id, message: messageOf(error) })
          }
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ids.length) }, worker))
    // 保持原顺序，方便对照。
    failed.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    return { action, ok, failed, operations }
  }

  /**
   * 执行一个动作。返回失败的 id（批量时调用方据此把选择收窄到失败项）。
   */
  async function run(action: ActionItem, ids: readonly string[]): Promise<readonly string[]> {
    if (action.id === 'create') {
      if (allowed(action)) options.openCreate()
      return []
    }
    if (action.id === 'edit') {
      if (allowed(action) && ids[0]) options.openEdit(ids[0])
      return []
    }
    if (action.panel !== null) {
      // 面板自己收集参数、确认与提交；这里只做身份复核。
      if (allowed(action)) options.openPanel(action as ActionItem & { panel: string }, ids[0] ?? null)
      return []
    }
    const keys = ids.map((id) => lockKey(action, id))
    if (ids.length === 0 || keys.some((key) => running.value.has(key))) return []
    if (!allowed(action)) return []
    lock(keys, true)
    try {
      if (!(await confirmed(action, ids))) return []
      if (action.scope === 'batch') batchResult.value = null
      const result = await settle(action, ids)
      if (result.ok > 0) admin.queries.invalidate([...options.scope.value])
      if (action.scope === 'batch' || ids.length > 1) {
        batchResult.value = { action, ok: result.ok, failed: result.failed }
      } else if (result.failed.length === 0) {
        admin.notifier.info(`已${action.label}「${options.titleOf(ids[0] ?? '')}」`, 'success', result.operations[0] ?? null)
      } else if (!unknown.value) {
        admin.notifier.info(`${action.label}失败：${result.failed[0]?.message ?? ''}`, 'danger')
      }
      return result.failed.map((f) => f.id)
    } catch (error) {
      admin.notifier.info(messageOf(error), 'danger')
      return ids
    } finally {
      lock(keys, false)
    }
  }

  return {
    rowActions,
    batchActions,
    pageActions,
    busyIds,
    batchResult,
    unknown,
    run,
    isRunning: (action: ActionItem, id: string) => running.value.has(lockKey(action, id)),
    clearResults(): void {
      batchResult.value = null
      unknown.value = null
    },
  }
}

export type ActionsState = ReturnType<typeof useActions>
