<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { applyAccess, pickWritable } from '../../../../../core/access'
import { buildCreate, buildPatch, changedFields, conflictRows, initDraft, rebaseDraft, sameValue, validateDraft, type ConflictRow } from '../../../../../core/form'
import { formatCell } from '../../../../../core/format'
import type { RuleError } from '../../../../../core/rules'
import type { CompiledResource, EnumOption, FormPlan } from '../../../../../core/types'
import { ADMIN_CONTEXT, createId, providerContext } from '../../../common/context'
import { hashKey, type QueryObserver } from '../../../common/query'
import { RequestError } from '../../../common/request'
import type { DataProvider, RecordResult } from '../../../provider'
import { readOne as readRecord } from './read-one'
import { recordEyebrow, recordTitle } from './record-text'
import type { Confirm } from '../../../widgets/feedback/use-confirm'
import OverlayPanel from '../../../widgets/overlay/overlay-panel.vue'
import type { ConflictHint, OptionState } from '../../../widgets/schema-form/sections'
import SchemaForm from '../../../widgets/schema-form/schema-form.vue'
import { kindOf, messageOf, receiptOf, requestIdOf, writeContext, writeFailureKind } from './write'

/**
 * 新建与编辑抽屉（technical-design §8.3、ui-design §8 第 3、4、7、8 条）。
 * - 编辑以详情为基准建立快照与独立草稿；更新只发变化的可写字段，无变化不发请求；
 * - 提交时按当前能力重算可写集合，失去权限的字段不提交（A03）；
 * - 版本冲突保留草稿，并排展示原值与服务端最新值，按新版本再保存（F04）；
 * - 结果未知时不重放，提供「重新核实」：重读记录判断是否已生效；
 * - 有未保存更改时关闭或离开先确认。
 */
export type EditTarget = { readonly mode: 'create' } | { readonly mode: 'edit'; readonly id: string }

const props = defineProps<{
  target: EditTarget | null
  resource: CompiledResource
  provider: DataProvider
  scope: readonly unknown[]
  confirm: Confirm
}>()
const emit = defineEmits<{ close: [] }>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] edit-drawer 必须在 createAdminApp 创建的应用中使用')
const admin = ctx
const session = admin.session
let disposed = false
onBeforeUnmount(() => { disposed = true })
const prefix = createId('form')

type Phase = 'loading' | 'ready' | 'error'
const phase = ref<Phase>('ready')
const loadError = shallowRef<{ message: string; requestId: string } | null>(null)
const base = shallowRef<Record<string, unknown>>({})
const version = ref<string | null>(null)
const draft = shallowRef<Record<string, unknown>>({})
const errors = shallowRef<Record<string, RuleError>>({})
const summary = shallowRef<string[]>([])
const submitting = ref(false)
const failure = shallowRef<{ message: string; requestId: string } | null>(null)
const conflict = shallowRef<{ version: string | null; latest: Record<string, unknown>; rows: ConflictRow[] } | null>(null)
const unknown = shallowRef<{ operation: string; patch: Record<string, unknown> } | null>(null)
const verifyNote = ref<string | null>(null)
const choices = shallowRef<Record<string, OptionState>>({})
const form = ref<InstanceType<typeof SchemaForm> | null>(null)
const overlay = ref<InstanceType<typeof OverlayPanel> | null>(null)

const access = computed(() => applyAccess(props.resource, session.can))
const plan = computed<FormPlan>(() => (props.target?.mode === 'create' ? access.value.create : access.value.edit))
const recordId = computed(() => (props.target?.mode === 'edit' ? props.target.id : null))
const title = computed(() => {
  if (props.target?.mode === 'create') return `新建${props.resource.label}`
  return recordTitle(props.resource, base.value, recordId.value ?? `编辑${props.resource.label}`, access.value.hidden)
})
const eyebrow = computed(() => recordEyebrow(recordId.value, version.value))

const dirty = computed(() => {
  if (!props.target || phase.value !== 'ready') return false
  if (props.target.mode === 'create') return JSON.stringify(buildCreate(plan.value, draft.value)) !== JSON.stringify(buildCreate(plan.value, initDraft(plan.value)))
  return changedFields(plan.value, base.value, draft.value).length > 0
})

const conflictHints = computed<Record<string, ConflictHint>>(() => {
  const out: Record<string, ConflictHint> = {}
  for (const row of conflict.value?.rows ?? []) {
    const field = props.resource.fields.find((f) => f.id === row.id)
    if (!field) continue
    const show = (v: unknown) => formatCell(field, v, { locale: admin.config.locale, timeZone: admin.config.timeZone }).text
    out[row.id] = { original: show(row.original), latest: show(row.latest) }
  }
  return out
})

/** 读取记录：每次都向服务端确认最新版本（编辑前确认版本），所以先让缓存失效。 */
function readOne(id: string): Promise<RecordResult<Record<string, unknown>>> {
  admin.queries.invalidate([...props.scope, 'one', id])
  return admin.queries.fetch([...props.scope, 'one', id], ({ signal }) => readRecord(props.provider, props.resource.provider, id, providerContext(admin, signal)))
}

function reset(): void {
  errors.value = {}
  summary.value = []
  failure.value = null
  conflict.value = null
  unknown.value = null
  verifyNote.value = null
  submitting.value = false
  loadError.value = null
}

async function load(): Promise<void> {
  const target = props.target
  reset()
  if (!target) return
  if (target.mode === 'create') {
    base.value = {}
    version.value = null
    draft.value = initDraft(plan.value)
    phase.value = 'ready'
    return
  }
  phase.value = 'loading'
  try {
    const result = await readOne(target.id)
    if (props.target !== target) return
    base.value = result.record as Record<string, unknown>
    version.value = result.version ?? null
    draft.value = initDraft(plan.value, base.value)
    phase.value = 'ready'
    await nextTick()
    overlay.value?.focusInitial()
  } catch (error) {
    if (props.target !== target || kindOf(error) === 'canceled') return
    loadError.value = { message: messageOf(error), requestId: requestIdOf(error, '') }
    phase.value = 'error'
  }
}

watch(
  () => props.target,
  () => void load(),
  { immediate: true },
)

// 远程候选（F03）：依赖值一变就换查询键，旧请求被取消、迟到结果被丢弃，只显示最终候选。
const observers = new Map<string, { hash: string; observer: QueryObserver<readonly EnumOption[]> }>()
const remote = computed(() => plan.value.fields.filter((item) => item.mode === 'editable' && item.field.kind === 'enum' && item.field.source === 'provider'))

function syncOptions(): void {
  const active = new Set<string>()
  for (const item of remote.value) {
    active.add(item.id)
    const deps: Record<string, unknown> = {}
    for (const dep of item.dependsOn) deps[dep] = draft.value[dep]
    const blank = item.dependsOn.some((dep) => deps[dep] === undefined || deps[dep] === null || deps[dep] === '')
    const key = [...props.scope, 'options', item.id, deps]
    const hash = blank ? 'blank' : hashKey(key)
    if (observers.get(item.id)?.hash === hash) continue
    observers.get(item.id)?.observer.unsubscribe()
    observers.delete(item.id)
    if (blank) {
      choices.value = { ...choices.value, [item.id]: { options: [], busy: false, error: null } }
      continue
    }
    const loader = props.provider.options?.[item.id]
    if (!loader) {
      choices.value = { ...choices.value, [item.id]: { options: null, busy: false, error: `数据提供器没有实现 options.${item.id}` } }
      continue
    }
    const observer = admin.queries.observe<readonly EnumOption[]>(
      key,
      ({ signal }) => loader(deps, providerContext(admin, signal)),
      (state) => {
        choices.value = {
          ...choices.value,
          [item.id]: {
            options: state.status === 'success' ? (state.data ?? []) : null,
            busy: state.fetching && state.data === undefined,
            error: state.status === 'error' ? messageOf(state.error) : null,
          },
        }
      },
      { staleTime: 60_000 },
    )
    observers.set(item.id, { hash, observer })
  }
  for (const [id, entry] of observers) {
    if (active.has(id)) continue
    entry.observer.unsubscribe()
    observers.delete(id)
  }
}

function stopOptions(): void {
  for (const entry of observers.values()) entry.observer.unsubscribe()
  observers.clear()
  choices.value = {}
}

watch(
  () => (props.target && phase.value === 'ready' ? remote.value.map((item) => item.dependsOn.map((dep) => draft.value[dep])) : null),
  (deps) => (deps ? syncOptions() : stopOptions()),
  { deep: true, immediate: true },
)
onBeforeUnmount(stopOptions)

function retryOptions(id: string): void {
  void observers.get(id)?.observer.refetch()
}

function loadedChoices(): Record<string, readonly EnumOption[]> {
  const out: Record<string, readonly EnumOption[]> = {}
  for (const [id, state] of Object.entries(choices.value)) if (state.options) out[id] = state.options
  return out
}

/** 服务端字段错误：可见字段定位到表单，不可见的放进摘要。 */
function applyServerErrors(error: RequestError): boolean {
  if (error.fields.length === 0) return false
  const visible: Record<string, RuleError> = {}
  const rest: string[] = []
  for (const item of error.fields) {
    const id = item.path.split('.')[0] ?? ''
    if (plan.value.fields.some((f) => f.id === id && f.mode === 'editable')) visible[id] = { code: 'type', message: item.message }
    else rest.push(item.message)
  }
  errors.value = visible
  summary.value = rest
  void form.value?.focusFirstError()
  return true
}

/** 纠正已报错的字段时即时复核，保留其他字段的服务端提示。 */
function updateDraft(next: Record<string, unknown>): void {
  const previous = draft.value
  draft.value = next
  const changed = Object.keys(errors.value).filter((id) => !Object.is(previous[id], next[id]))
  if (!changed.length) return
  const found = validateDraft(plan.value, next, loadedChoices())
  const remaining = Object.fromEntries(Object.entries(errors.value).filter(([id]) => !changed.includes(id)))
  for (const id of changed) {
    const error = found[id]
    if (error) remaining[id] = error
  }
  errors.value = remaining
}

async function submit(): Promise<void> {
  if (!session.active || unknown.value || submitting.value || !props.target || phase.value !== 'ready') return
  failure.value = null
  verifyNote.value = null
  const found = validateDraft(plan.value, draft.value, loadedChoices())
  errors.value = found
  summary.value = []
  if (Object.keys(found).length > 0) {
    void form.value?.focusFirstError()
    return
  }
  // A03：按「当前」能力重算可写集合，旧草稿里已失去权限的字段被丢弃并说明。
  const current = applyAccess(props.resource, session.can)
  const target = props.target
  const currentPlan = target.mode === 'create' ? current.create : current.edit
  const intended = target.mode === 'create' ? buildCreate(plan.value, draft.value) : buildPatch(plan.value, base.value, draft.value)
  const { values, dropped } = pickWritable(currentPlan, intended)
  if (dropped.length > 0) {
    const labels = dropped.map((id) => props.resource.fields.find((f) => f.id === id)?.label ?? id)
    admin.notifier.info(`${labels.join('、')}已没有修改权限，这些更改没有提交`, 'warning')
  }
  if (target.mode === 'edit' && Object.keys(values).length === 0) {
    admin.notifier.info('没有需要保存的修改', 'warning')
    if (dropped.length === 0) emit('close')
    return
  }

  submitting.value = true
  const wctx = writeContext(admin)
  const scope = props.scope
  const currentWrite = () => !disposed && props.target === target && props.scope === scope &&
    session.active && session.state.generation === wctx.generation
  try {
    if (target.mode === 'create') await props.provider.create?.(values, wctx)
    else await props.provider.update?.(target.id, values, { ...wctx, version: version.value })
    if (!currentWrite()) return
    const receipt = receiptOf(wctx)
    admin.queries.invalidate([...props.scope])
    submitting.value = false
    admin.notifier.info(target.mode === 'create' ? `已新建${props.resource.label}` : `已保存「${title.value}」`, 'success', receipt.operation)
    emit('close')
  } catch (error) {
    if (!currentWrite()) return
    submitting.value = false
    const kind = writeFailureKind(error)
    if (kind === 'conflict' && target.mode === 'edit') {
      try {
        const latest = await readOne(target.id)
        if (!currentWrite()) return
        const record = latest.record as Record<string, unknown>
        conflict.value = { version: latest.version ?? null, latest: record, rows: conflictRows(plan.value, base.value, draft.value, record) }
      } catch (readError) {
        if (!currentWrite()) return
        failure.value = { message: `记录已被他人修改，但没能读取最新版本：${messageOf(readError)}`, requestId: requestIdOf(readError, wctx.requestId) }
      }
      return
    }
    if (kind === 'unknown-result') {
      unknown.value = { operation: wctx.operation, patch: values }
      return
    }
    if (error instanceof RequestError && error.kind === 'validation' && applyServerErrors(error)) return
    failure.value = { message: messageOf(error), requestId: requestIdOf(error, wctx.requestId) }
  }
}

/** 冲突后以服务端最新版本为基准重建草稿并保存（「基于版本 N 保存」）。 */
function saveOnLatest(): void {
  const current = conflict.value
  if (!current) return
  draft.value = rebaseDraft(plan.value, base.value, draft.value, current.latest)
  base.value = current.latest
  version.value = current.version
  conflict.value = null
  void submit()
}

/** 结果未知时核实：编辑重读记录，看本次修改是否已生效；新建请调用方刷新列表核实。 */
async function verify(): Promise<void> {
  const pending = unknown.value
  if (!pending || !props.target) return
  if (props.target.mode === 'create') {
    admin.queries.invalidate([...props.scope, 'list'])
    verifyNote.value = '已刷新列表：请在列表中确认是否已新建，再决定是否重新提交'
    return
  }
  try {
    const latest = await readOne(props.target.id)
    const record = latest.record as Record<string, unknown>
    if (disposed || !session.active || unknown.value !== pending) return
    const applied = Object.entries(pending.patch).every(([key, value]) => sameValue(record[key], value))
    unknown.value = null
    if (applied) {
      admin.queries.invalidate([...props.scope])
      admin.notifier.info(`已核实：「${title.value}」的修改已生效`, 'success', pending.operation)
      emit('close')
    } else {
      // 记录值只能反映当前状态，不能证明上次操作失败。只保留提交过的差异。
      const intended = { ...base.value, ...pending.patch }
      const rows = conflictRows(plan.value, base.value, intended, record)
        .filter((row) => !sameValue(row.latest, row.mine))
      draft.value = rebaseDraft(plan.value, base.value, intended, record)
      if (rows.length) {
        base.value = record
        conflict.value = { version: latest.version ?? null, latest: record, rows }
      } else {
        base.value = record
        version.value = latest.version ?? null
      }
      verifyNote.value = `当前记录与提交内容不一致，请核对操作 ${pending.operation} 的回执后再决定是否保存。`
    }
  } catch (error) {
    if (disposed || !session.active || unknown.value !== pending) return
    verifyNote.value = `没能核实：${messageOf(error)}`
  }
}

/** 请求关闭；有未保存的更改先确认。返回是否已关闭（离开页面的守卫据此决定）。 */
async function requestClose(): Promise<boolean> {
  if (submitting.value) return false
  if (dirty.value) {
    const ok = await props.confirm.ask({
      title: '放弃未保存的更改？',
      message: '关闭后，这次填写的内容不会保留。',
      confirmLabel: '放弃更改',
      cancelLabel: '继续编辑',
      danger: true,
    })
    if (!ok) return false
  }
  emit('close')
  return true
}

defineExpose({ requestClose, dirty })
</script>

<template>
  <OverlayPanel ref="overlay" :open="props.target !== null" kind="drawer" :title="title" :eyebrow="eyebrow" :busy="submitting" @close="requestClose">
    <template v-if="phase === 'ready' && form && form.sections.length > 1" #nav>
      <nav class="vsa-drawer__nav" aria-label="表单区块">
        <button
          v-for="section in form.sections"
          :key="section.id"
          type="button"
          class="vsa-drawer__anchor"
          :class="{ 'has-error': section.errors > 0 }"
          @click="form?.focusSection(section.id)"
        >
          {{ section.label }}<template v-if="section.errors > 0"> · {{ section.errors }} 个错误</template>
        </button>
      </nav>
    </template>

    <div v-if="phase === 'loading'" class="vsa-drawer__loading" role="status" aria-busy="true">
      <span v-for="n in 4" :key="n" class="vsa-drawer__bar" />
      <span class="vsa-visually-hidden">正在读取最新版本</span>
    </div>
    <div v-else-if="phase === 'error'" class="vsa-state" role="alert">
      <div class="vsa-state__title">没能读取这条记录</div>
      <p class="vsa-state__text">{{ loadError?.message }}</p>
      <button type="button" class="vsa-btn vsa-btn--outline" @click="load">重试</button>
      <span v-if="loadError?.requestId" class="vsa-state__id vsa-num">请求标识 {{ loadError.requestId }}</span>
    </div>
    <template v-else>
      <div v-if="Object.keys(errors).length > 0 || summary.length > 0" class="vsa-notice vsa-notice--danger vsa-drawer__notice" role="alert">
        <span>有 {{ Object.keys(errors).length + summary.length }} 处需要修改<template v-if="summary.length > 0">：{{ summary.join('；') }}</template></span>
      </div>
      <div v-if="conflict" class="vsa-notice vsa-notice--warning vsa-drawer__notice" role="alert">
        <span>
          这条记录已被他人修改<template v-if="conflict.version">（现为版本 {{ conflict.version }}）</template>。你的草稿已保留<template v-if="conflict.rows.length > 0">，下面标出了双方都改过的 {{ conflict.rows.length }} 个字段</template>。
        </span>
      </div>
      <div v-if="unknown" class="vsa-notice vsa-notice--warning vsa-drawer__notice" role="alert">
        <span>保存的结果尚未确认，不会自动重试。</span>
        <button type="button" class="vsa-notice__action" @click="verify">重新核实</button>
        <span class="vsa-notice__id vsa-num">操作 {{ unknown.operation }}</span>
      </div>
      <div v-if="verifyNote" class="vsa-notice vsa-notice--info vsa-drawer__notice" role="status">{{ verifyNote }}</div>
      <div v-if="failure" class="vsa-notice vsa-notice--danger vsa-drawer__notice" role="alert">
        <span>保存失败：{{ failure.message }}</span>
        <span class="vsa-notice__id vsa-num">请求 {{ failure.requestId }}</span>
      </div>
      <SchemaForm
        ref="form"
        :plan="plan"
        :draft="draft"
        :errors="errors"
        :choices="choices"
        :conflicts="conflictHints"
        :locked="submitting || unknown !== null"
        :id-prefix="prefix"
        @update:draft="updateDraft"
        @retry-options="retryOptions"
      />
    </template>

    <template #footer>
      <span class="vsa-drawer__status" role="status">
        <template v-if="submitting"><span class="vsa-spinner" aria-hidden="true" />保存中</template>
        <template v-else-if="dirty"><span class="vsa-drawer__dot" aria-hidden="true" />有未保存的更改</template>
      </span>
      <div class="vsa-drawer__buttons">
        <button type="button" class="vsa-btn vsa-btn--quiet" :disabled="submitting" @click="requestClose">取消</button>
        <button v-if="conflict" type="button" class="vsa-btn vsa-btn--primary" @click="saveOnLatest">基于版本 {{ conflict.version ?? '最新' }} 保存</button>
        <button v-else type="button" class="vsa-btn vsa-btn--primary" :class="{ 'is-busy': submitting }" :disabled="phase !== 'ready' || unknown !== null" :aria-disabled="submitting || undefined" @click="submit">
          <span v-if="submitting" class="vsa-spinner" aria-hidden="true" />{{ submitting ? '保存中' : props.target?.mode === 'create' ? '新建' : '保存' }}
        </button>
      </div>
    </template>
  </OverlayPanel>
</template>

<style scoped>
.vsa-drawer__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 32px 16px;
}

.vsa-drawer__anchor {
  padding: 6px 12px;
  border: 0;
  border-radius: 14px;
  background: var(--vsa-bg);
  color: var(--vsa-text-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.vsa-drawer__anchor:first-child {
  background: var(--vsa-text);
  color: var(--vsa-surface);
}

.vsa-drawer__anchor.has-error {
  background: var(--vsa-primary-subtle);
  color: var(--vsa-danger);
}

.vsa-drawer__notice {
  margin-bottom: 16px;
}

.vsa-drawer__loading {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-top: 8px;
}

.vsa-drawer__bar {
  height: 42px;
  border-radius: var(--vsa-radius-input);
  background: var(--vsa-sunken);
}

.vsa-drawer__status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--vsa-text-2);
}

.vsa-drawer__dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  background: var(--vsa-warning-bar);
}

.vsa-drawer__buttons {
  display: flex;
  gap: 10px;
  margin-left: auto;
}

@media (max-width: 767px) {
  .vsa-drawer__buttons {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .vsa-drawer__nav {
    padding: 0 16px 12px;
    overflow-x: auto;
    flex-wrap: nowrap;
  }
}
</style>
