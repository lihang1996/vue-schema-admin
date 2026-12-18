<script setup lang="ts">
import { computed, inject, provide, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRouter } from 'vue-router'
import { applyAccess } from '../../../../core/access'
import { formatCell } from '../../../../core/format'
import type { FieldDef } from '../../../../core/types'
import { ADMIN_CONTEXT, createId } from '../../common/context'
import { isCanceled } from '../../common/query'
import { RequestError } from '../../common/request'
import { PANEL_HOST, type PanelHost } from '../../common/use-panel'
import { useQuery } from '../../common/use-query'
import type { DataProvider } from '../../provider'
import ConfirmDialog from '../../widgets/feedback/confirm-dialog.vue'
import { useConfirm } from '../../widgets/feedback/use-confirm'
import WorkspaceSwitch from '../../widgets/layout/workspace-switch.vue'
import PanelDialog, { type PanelTarget } from './panel-dialog.vue'
import EditDrawer, { type EditTarget } from './resource-view/edit-drawer.vue'
import { useActions, type ActionItem } from './resource-view/use-actions'

/**
 * 详情页（ui-design §6 详情页）：主列放关键数值与分组信息，侧列放业务面板（流水、历史）；
 * 页头放主操作「编辑」与次要动作。记录与编辑抽屉、动作面板共用同一个查询键，
 * 键带实例、工作区与会话代次前缀，换号或切区后不会闪现上一身份的内容（A02）。
 */
const props = defineProps<{ resourceId: string; recordId: string }>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] detail-view 必须在 createAdminApp 创建的应用中使用')
const admin = ctx
const session = admin.session
const router = useRouter()
const format = { locale: admin.config.locale, timeZone: admin.config.timeZone }

const resource = computed(() => {
  const found = admin.model.resources.find((r) => r.id === props.resourceId)
  if (!found) throw new Error(`[vsa] 未知资源 "${props.resourceId}"`)
  return found
})
const access = computed(() => applyAccess(resource.value, session.can))
const provider = computed<DataProvider>(() => {
  const found = admin.providers.get(resource.value.provider)
  if (!found) throw new Error(`[vsa] 资源 "${props.resourceId}" 缺少数据提供器 "${resource.value.provider}"`)
  return found
})
const scope = computed(() => [...session.partition(), resource.value.id] as const)
const listPath = computed(() => resource.value.menu.path)

let lastRequestId = ''
const one = useQuery(
  admin.queries,
  () => [...scope.value, 'one', props.recordId],
  async ({ signal }) => {
    const getOne = provider.value.getOne
    if (!getOne) throw Object.assign(new Error(`数据提供器 ${resource.value.provider} 没有实现 getOne，无法显示详情`), { retryable: false })
    const [, , generation] = session.partition()
    lastRequestId = createId('req')
    const result = await getOne.call(provider.value, props.recordId, {
      appId: admin.appId,
      workspace: session.state.workspace?.id ?? null,
      generation,
      request: admin.request,
      locale: admin.config.locale,
      timeZone: admin.config.timeZone,
      signal,
      requestId: lastRequestId,
    })
    if (typeof result !== 'object' || result === null || typeof result.record !== 'object' || result.record === null) {
      throw Object.assign(new Error(`数据提供器 ${resource.value.provider} 的 getOne 必须返回 { record, version? }`), { retryable: false })
    }
    return result
  },
  () => session.active && access.value.visible,
)

const state = computed(() => one.state.value)
const record = computed(() => (state.value.data?.record ?? null) as Readonly<Record<string, unknown>> | null)
const version = computed(() => {
  const v = state.value.data?.version
  return v === undefined || v === null ? null : String(v)
})
const failure = computed(() => {
  const { status, error } = state.value
  if (status !== 'error' || isCanceled(error)) return null
  return {
    notFound: error instanceof RequestError && error.kind === 'not-found',
    message: error instanceof Error ? error.message : String(error),
    requestId: error instanceof RequestError ? error.requestId : lastRequestId,
  }
})
watch(failure, (next) => {
  if (next && !next.notFound) console.error(`[vsa] ${resource.value.label}详情加载失败（请求 ${next.requestId}）`, state.value.error)
})

const titleField = computed(() => resource.value.fields.find((f) => f.kind === 'text' && f.id !== resource.value.identity))
const title = computed(() => {
  const name = titleField.value && record.value ? record.value[titleField.value.id] : undefined
  return typeof name === 'string' && name !== '' ? name : props.recordId
})
const eyebrow = computed(() => [props.recordId, version.value !== null ? `版本 ${version.value}` : null].filter(Boolean).join(' · '))

const KEY_KINDS = new Set(['money', 'integer'])
/** 关键数值：首组里的前三个金额或整数字段。 */
const keyFields = computed(() => (access.value.detail[0]?.fields ?? []).filter((f) => KEY_KINDS.has(f.kind)).slice(0, 3))
const groups = computed(() =>
  access.value.detail
    .map((group, index) => ({
      label: group.label ?? (index === 0 ? '基本信息' : null),
      fields: group.fields.filter((f) => f.id !== resource.value.identity && !(index === 0 && keyFields.value.includes(f))),
    }))
    .filter((g) => g.fields.length > 0),
)
function show(field: FieldDef) {
  return formatCell(field, record.value?.[field.id], format)
}

// 动作：编辑与行动作（含面板动作）。删除成功后回到列表。
const confirm = useConfirm()
const target = shallowRef<EditTarget | null>(null)
const panelTarget = shallowRef<PanelTarget | null>(null)
const drawer = ref<InstanceType<typeof EditDrawer> | null>(null)
const actions = useActions({
  admin,
  resource,
  access,
  provider,
  viewActions: computed(() => access.value.actions),
  scope,
  confirm,
  openCreate: () => undefined,
  openEdit: (id) => (target.value = { mode: 'edit', id }),
  openPanel: (action, id) => (panelTarget.value = { action, id }),
  titleOf: () => title.value,
  // 详情页只有「编辑」可以由框架提供，新建在列表页。
  implicit: computed(() => ['edit']),
})
const editAction = computed(() => actions.rowActions.value.find((a) => a.id === 'edit') ?? null)
const otherActions = computed(() => actions.rowActions.value.filter((a) => a.id !== 'edit'))

async function run(action: ActionItem): Promise<void> {
  const failed = await actions.run(action, [props.recordId])
  if (action.id === 'remove' && failed.length === 0 && !actions.unknown.value) void router.replace(listPath.value)
}

function back(): void {
  const previous = (window.history.state as { back?: unknown } | null)?.back
  if (typeof previous === 'string' && previous.split('?')[0] === listPath.value) router.back()
  else void router.push(listPath.value)
}

watch(
  () => session.partition().join('|'),
  () => {
    target.value = null
    panelTarget.value = null
    actions.clearResults()
  },
)

async function guard(): Promise<boolean> {
  if (!target.value || !drawer.value) return true
  return drawer.value.requestClose()
}
onBeforeRouteLeave(guard)
onBeforeRouteUpdate(guard)

// 侧列面板：拿到同一份记录；写入完成后失效本资源查询，不关闭任何东西。
const asideComponent = computed(() => (resource.value.aside ? (admin.panels.get(resource.value.aside) ?? null) : null))
const asideHost: PanelHost = {
  get resourceId() {
    return resource.value.id
  },
  get recordId() {
    return props.recordId
  },
  record,
  version,
  action: null,
  done({ message, operation = null }) {
    admin.queries.invalidate([...scope.value])
    admin.notifier.info(message, 'success', operation)
  },
  close: () => undefined,
  setBusy: () => undefined,
  footer: ref(null),
}
provide(PANEL_HOST, asideHost)
</script>

<template>
  <section class="vsa-detail" :aria-labelledby="`vsa-detail-${resource.id}`">
    <header class="vsa-detail__head">
      <div class="vsa-detail__titles">
        <div class="vsa-detail__context">
          <WorkspaceSwitch v-if="session.state.workspaces.length > 1" />
          <span v-else-if="session.state.workspace">{{ session.state.workspace.label }}</span>
          <span v-else>{{ admin.config.title }}</span>
          ·
          <a :href="router.resolve(listPath).href" class="vsa-detail__back" @click.prevent="back">{{ resource.label }}</a>
        </div>
        <span class="vsa-detail__eyebrow vsa-num">{{ eyebrow }}</span>
        <h1 :id="`vsa-detail-${resource.id}`" class="vsa-detail__title">{{ record ? title : props.recordId }}</h1>
      </div>
      <div v-if="access.visible && record" class="vsa-detail__actions">
        <button
          v-for="action in otherActions"
          :key="action.id"
          type="button"
          class="vsa-btn"
          :class="action.danger ? 'vsa-btn--danger-outline' : 'vsa-btn--outline'"
          :disabled="actions.isRunning(action, props.recordId)"
          @click="run(action)"
        >
          {{ action.label }}
        </button>
        <button v-if="editAction" type="button" class="vsa-btn vsa-btn--primary" @click="run(editAction)">编辑</button>
      </div>
    </header>

    <div v-if="actions.unknown.value" class="vsa-notice vsa-notice--warning" role="status">
      「{{ actions.unknown.value.action.label }}」结果尚未确认（操作 <span class="vsa-num">{{ actions.unknown.value.operation }}</span>）。没有自动重试，请刷新后核实。
      <button type="button" class="vsa-notice__action" @click="one.refetch()">刷新核实</button>
    </div>

    <div v-if="!access.visible" class="vsa-state" role="alert">
      <div class="vsa-state__title">没有权限查看{{ resource.label }}</div>
      <p class="vsa-state__text">需要能力 <span class="vsa-num">{{ access.required }}</span>。请联系管理员开通，或切换到有权限的工作区。</p>
      <RouterLink to="/" class="vsa-btn vsa-btn--outline">回到首页</RouterLink>
    </div>
    <div v-else-if="failure?.notFound" class="vsa-state" role="alert">
      <div class="vsa-state__title">{{ resource.label }} {{ props.recordId }} 不存在或已被删除</div>
      <p class="vsa-state__text">它可能已被删除，或不属于当前工作区。</p>
      <RouterLink :to="listPath" class="vsa-btn vsa-btn--outline">返回{{ resource.label }}列表</RouterLink>
    </div>
    <div v-else-if="failure && !record" class="vsa-state" role="alert">
      <div class="vsa-state__title">详情没有加载出来</div>
      <p class="vsa-state__text">{{ failure.message }}<br /><span class="vsa-num">请求 {{ failure.requestId }}</span></p>
      <button type="button" class="vsa-btn vsa-btn--outline" @click="one.refetch()">重试</button>
    </div>
    <div v-else class="vsa-detail__body" :class="{ 'has-aside': asideComponent }">
      <div class="vsa-detail__main" :aria-busy="!record || undefined">
        <div v-if="keyFields.length > 0" class="vsa-detail__stats">
          <div v-for="field in keyFields" :key="field.id" class="vsa-detail__stat">
            <span class="vsa-detail__stat-label">{{ field.label }}</span>
            <span v-if="record" class="vsa-detail__stat-value vsa-num" :class="{ 'is-empty': show(field).empty }">{{ show(field).text }}</span>
            <span v-else class="vsa-skeleton vsa-detail__stat-skeleton" />
          </div>
        </div>
        <section v-for="group in groups" :key="group.label ?? '_'" class="vsa-detail__card" :aria-label="group.label ?? undefined">
          <h2 v-if="group.label" class="vsa-detail__card-title">{{ group.label }}</h2>
          <dl class="vsa-detail__fields">
            <div v-for="field in group.fields" :key="field.id" class="vsa-detail__field">
              <dt>{{ field.label }}</dt>
              <dd v-if="record" :class="{ 'vsa-num': field.kind !== 'text' && field.kind !== 'enum', 'is-empty': show(field).empty }">
                <span v-if="field.kind === 'enum' && show(field).tone" class="vsa-tag" :class="show(field).tone !== 'neutral' ? `vsa-tag--${show(field).tone}` : undefined">{{ show(field).text }}</span>
                <template v-else>{{ show(field).text }}</template>
              </dd>
              <dd v-else><span class="vsa-skeleton" /></dd>
            </div>
          </dl>
        </section>
        <p v-if="failure && record" class="vsa-detail__stale" role="status">
          刷新失败，显示的是上次读取的数据。<button type="button" class="vsa-notice__action" @click="one.refetch()">重试</button>
        </p>
      </div>
      <aside v-if="asideComponent" class="vsa-detail__aside" :aria-label="`${resource.label}的相关记录`">
        <component :is="asideComponent" v-if="record" :resource-id="resource.id" :record-id="props.recordId" />
        <span v-else class="vsa-skeleton" />
      </aside>
    </div>

    <EditDrawer ref="drawer" :target="target" :resource="resource" :provider="provider" :scope="scope" :confirm="confirm" @close="target = null" @saved="target = null" />
    <PanelDialog :target="panelTarget" :resource="resource" :provider="provider" :scope="scope" @close="panelTarget = null" @done="panelTarget = null" />
    <ConfirmDialog :confirm="confirm" />
  </section>
</template>

<style scoped>
.vsa-detail {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 1360px;
}

.vsa-detail__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}

.vsa-detail__titles {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.vsa-detail__context {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--vsa-text-2);
  font-size: 13px;
}

.vsa-detail__back {
  color: var(--vsa-link);
  text-decoration: none;
}

.vsa-detail__back:hover {
  text-decoration: underline;
}

.vsa-detail__eyebrow {
  color: var(--vsa-text-2);
  font-size: 13px;
}

.vsa-detail__title {
  margin: 0;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.vsa-detail__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.vsa-detail__body {
  display: grid;
  gap: 24px;
  align-items: start;
}

.vsa-detail__body.has-aside {
  grid-template-columns: minmax(0, 1fr) 380px;
}

.vsa-detail__main {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}

.vsa-detail__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.vsa-detail__stat {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 20px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.vsa-detail__stat-label {
  color: var(--vsa-text-2);
  font-size: 13px;
}

.vsa-detail__stat-value {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
}

.vsa-detail__stat-skeleton {
  width: 96px;
  height: 28px;
}

.vsa-detail__card {
  padding: 20px 24px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.vsa-detail__card-title {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 600;
}

.vsa-detail__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 24px;
  margin: 0;
}

.vsa-detail__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.vsa-detail__field dt {
  color: var(--vsa-text-2);
  font-size: 13px;
}

.vsa-detail__field dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.vsa-detail__field dd.is-empty,
.vsa-detail__stat-value.is-empty {
  color: var(--vsa-text-2);
}

.vsa-detail__aside {
  min-width: 0;
  padding: 20px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.vsa-detail__stale {
  margin: 0;
  color: var(--vsa-text-2);
  font-size: 13px;
}

@media (max-width: 1279px) {
  .vsa-detail__body.has-aside {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .vsa-detail__title {
    font-size: 24px;
  }

  .vsa-detail__fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .vsa-detail__actions .vsa-btn {
    height: 44px;
  }
}
</style>
