<script setup lang="ts">
import { computed, inject, ref, shallowRef, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { applyAccess } from '../../../../../core/access'
import { ADMIN_CONTEXT, findProvider, findResource } from '../../../common/context'
import { isCanceled } from '../../../common/query'
import { RequestError } from '../../../common/request'
import { useMedia } from '../../../common/use-media'
import type { DataProvider } from '../../../provider'
import ConfirmDialog from '../../../widgets/feedback/confirm-dialog.vue'
import { useConfirm } from '../../../widgets/feedback/use-confirm'
import WorkspaceSwitch from '../../../widgets/layout/workspace-switch.vue'
import { describeFilter } from '../../../widgets/schema-search-bar/describe'
import SchemaSearchBar from '../../../widgets/schema-search-bar/schema-search-bar.vue'
import SchemaTable from '../../../widgets/schema-table/schema-table.vue'
import PanelDialog, { type PanelTarget } from '../panel-dialog.vue'
import EditDrawer, { type EditTarget } from './edit-drawer.vue'
import ListPager from './list-pager.vue'
import { recordTitle } from './record-text'
import { useActions, type ActionItem } from './use-actions'
import { useDrawerGuard } from './use-drawer-guard'
import { useList } from './use-list'

/**
 * 资源页：组装筛选栏、表格、动作、编辑抽屉与分页（technical-design §4.4）。
 * 状态：无权限 → 首次加载（骨架）→ 有数据 / 暂无数据 / 无匹配 / 首次失败；刷新失败保留旧数据并标注时间。
 * 选中行、弹层随条件、页码、身份或工作区变化清空（technical-design §9.1）。
 */
const props = defineProps<{ resourceId: string }>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] resource-view 必须在 createAdminApp 创建的应用中使用')
const admin = ctx
const session = admin.session
const format = { locale: admin.config.locale, timeZone: admin.config.timeZone }

const resource = computed(() => findResource(admin, props.resourceId))
const access = computed(() => applyAccess(resource.value, session.can))
const provider = computed<DataProvider>(() => findProvider(admin, resource.value))

const list = useList(admin, resource, access, provider)
const confirm = useConfirm()
const compact = useMedia('(max-width: 767px)')

const target = shallowRef<EditTarget | null>(null)
const panelTarget = shallowRef<PanelTarget | null>(null)
const router = useRouter()
/** 有 getOne 时点名称进入详情页（ui-design §8 第 3 条）；否则直接打开编辑。 */
const hasDetail = computed(() => typeof provider.value.getOne === 'function')
function openRecord(id: string): void {
  if (hasDetail.value) {
    void router.push(`${resource.value.menu.path.replace(/\/$/, '')}/${encodeURIComponent(id)}`)
    return
  }
  const edit = actions.rowActions.value.find((a) => a.id === 'edit')
  if (edit) void actions.run(edit, [id])
}
const drawer = ref<InstanceType<typeof EditDrawer> | null>(null)
const selected = shallowRef<string[]>([])
const filtersOpen = ref(false)

function titleOf(id: string): string {
  const row = list.rows.value.find((r) => String(r[resource.value.identity]) === id)
  return recordTitle(resource.value, row, id, access.value.hidden)
}

const actions = useActions({
  admin,
  resource,
  access,
  provider,
  viewActions: list.actions,
  scope: computed(() => list.scope.value),
  confirm,
  openCreate: () => (target.value = { mode: 'create' }),
  openEdit: (id) => (target.value = { mode: 'edit', id }),
  openPanel: (action, id) => (panelTarget.value = { action, id }),
  titleOf,
  implicit: computed(() => list.view.value?.implicit ?? ['create', 'edit']),
})
const primaryAction = computed(() => actions.pageActions.value[0] ?? null)
const otherPageActions = computed(() => actions.pageActions.value.slice(1))

// 条件或页码变化清空选择；身份或工作区变化同时关闭弹层。
watch([list.queryId, list.page], () => (selected.value = []))
watch(
  () => session.partition().join('|'),
  () => {
    selected.value = []
    target.value = null
    panelTarget.value = null
  },
)
// 有未保存的更改时，离开路由、改地址或切换工作区先确认。
useDrawerGuard(session, drawer, target)

const state = computed(() => list.list.state.value)
const loading = computed(() => state.value.fetching || !session.active)
const failure = computed(() => {
  const { status, error } = state.value
  if (status !== 'error' || isCanceled(error)) return null
  const requestId = error instanceof RequestError ? error.requestId : list.requestId()
  const message = error instanceof Error ? error.message : String(error)
  return { message, requestId }
})
watch(failure, (next) => {
  if (next) console.error(`[vsa] ${resource.value.label}列表加载失败（请求 ${next.requestId}）`, state.value.error)
})
const loadedAt = computed(() => (state.value.updatedAt === null ? null : new Date(state.value.updatedAt)))
const firstLoad = computed(() => list.result.value === null)
const showSkeleton = computed(() => firstLoad.value && failure.value === null)
const timeText = computed(() =>
  loadedAt.value
    ? new Intl.DateTimeFormat(admin.config.locale, { timeZone: admin.config.timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(loadedAt.value)
    : '',
)

const applied = computed(() =>
  list.filterItems.value
    .filter((item) => list.filters.value[item.id] !== undefined)
    .map((item) => ({ id: item.id, text: describeFilter(item, list.filters.value[item.id], format) })),
)
const hasFilters = computed(() => applied.value.length > 0)

function reload(): void {
  void list.list.refetch()
}

/** 失败项按原因归组，同一原因只说一次：「库存超过 100：P-1036、P-1020 等 13 项」。 */
const failedGroups = computed(() => {
  const groups = new Map<string, string[]>()
  for (const f of actions.batchResult.value?.failed ?? []) groups.set(f.message, [...(groups.get(f.message) ?? []), f.id])
  return [...groups].map(([message, ids]) => ({ message, ids: ids.length > 6 ? `${ids.slice(0, 6).join('、')} 等 ${ids.length} 项` : ids.join('、') }))
})

/** 操作列宽：每个汉字约 14px，动作间距 12px，单元格左右内边距 32px；至少 140。 */
const actionsWidth = computed(() => {
  const items = actions.rowActions.value
  const text = items.reduce((sum, a) => sum + [...a.label].reduce((w, ch) => w + (ch.charCodeAt(0) > 0xff ? 14 : 8), 0), 0)
  return Math.max(140, Math.ceil(text + 12 * Math.max(0, items.length - 1) + 32))
})

async function runBatch(action: ActionItem): Promise<void> {
  const failed = await actions.run(action, selected.value)
  if (failed) selected.value = [...failed]
}

async function retryFailed(): Promise<void> {
  const result = actions.batchResult.value
  if (!result) return
  const ids = result.failed.map((f) => f.id)
  selected.value = ids
  const failed = await actions.run(result.action, ids)
  if (failed) selected.value = [...failed]
}

// 视图页签：按 WAI-ARIA tabs 的约定，方向键在页签间移动并切换（移动即激活），Home / End 跳到首尾；
// 页签用 aria-controls 指向内容区，内容区是 role="tabpanel"。
const hasTabs = computed(() => list.views.value.length > 1)
const tabId = (view: string): string => `vsa-tab-${resource.value.id}-${view}`
const panelId = computed(() => `vsa-panel-${resource.value.id}`)
function onTabKey(event: KeyboardEvent): void {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const tabs = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const current = tabs.findIndex((tab) => tab === document.activeElement)
  if (current === -1 || tabs.length < 2) return
  event.preventDefault()
  const last = tabs.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
  const view = list.views.value[next]
  if (!view) return
  list.setView(view.id)
  tabs[next]?.focus()
}
</script>

<template>
  <section class="vsa-list" :aria-labelledby="`vsa-title-${resource.id}`">
    <header class="vsa-list__head">
      <div class="vsa-list__titles">
        <div class="vsa-list__context">
          <WorkspaceSwitch v-if="session.state.workspaces.length > 1" />
          <span v-else-if="session.state.workspace">{{ session.state.workspace.label }}</span>
          <span v-else>{{ admin.config.title }}</span>
          · {{ resource.label }}
        </div>
        <h1 :id="`vsa-title-${resource.id}`" class="vsa-list__title">{{ resource.label }}</h1>
      </div>
      <div v-if="access.visible" class="vsa-list__meta">
        <span v-if="list.total.value !== null" class="vsa-list__count">共 <span class="vsa-num">{{ list.total.value }}</span> 条</span>
        <button type="button" class="vsa-btn vsa-btn--outline" :disabled="loading" @click="reload">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
          刷新
        </button>
        <button v-for="action in otherPageActions" :key="action.id" type="button" class="vsa-btn vsa-btn--outline" @click="actions.run(action, [])">{{ action.label }}</button>
        <button v-if="primaryAction && !compact" type="button" class="vsa-btn vsa-btn--primary" @click="actions.run(primaryAction, [])">
          <svg v-if="primaryAction.id === 'create'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          {{ primaryAction.label }}
        </button>
      </div>
    </header>

    <div v-if="access.visible && (list.views.value.length > 1 || list.filterItems.value.length > 0)" class="vsa-list__bar">
      <div v-if="hasTabs" role="tablist" aria-label="视图" class="vsa-tabs" @keydown="onTabKey">
        <button
          v-for="view in list.views.value"
          :id="tabId(view.id)"
          :key="view.id"
          type="button"
          role="tab"
          class="vsa-tabs__tab"
          :aria-selected="view.id === list.view.value?.id"
          :aria-controls="panelId"
          :tabindex="view.id === list.view.value?.id ? 0 : -1"
          @click="list.setView(view.id)"
        >
          {{ view.label }}
          <span v-if="view.id === list.view.value?.id && list.total.value !== null" class="vsa-tabs__count vsa-num">{{ list.total.value }}</span>
        </button>
      </div>
      <button
        v-if="list.filterItems.value.length > 0"
        type="button"
        class="vsa-list__toggle"
        :aria-expanded="filtersOpen"
        :aria-controls="`vsa-filters-${resource.id}`"
        @click="filtersOpen = !filtersOpen"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        筛选<span v-if="hasFilters" class="vsa-tabs__count vsa-num">{{ applied.length }}</span>
      </button>
    </div>

    <div :id="panelId" :role="hasTabs ? 'tabpanel' : undefined" :aria-labelledby="hasTabs && list.view.value ? tabId(list.view.value.id) : undefined" class="vsa-list__panel">
      <div v-if="access.visible && filtersOpen" :id="`vsa-filters-${resource.id}`">
        <SchemaSearchBar :items="list.filterItems.value" :applied="list.filters.value" @apply="list.applyFilters" @reset="list.resetFilters" />
      </div>

      <div v-if="access.visible && hasFilters" class="vsa-chips" aria-label="已应用的条件">
        <span v-for="chip in applied" :key="chip.id" class="vsa-chip">
          {{ chip.text }}
          <button type="button" class="vsa-chip__remove" :aria-label="`移除条件 ${chip.text}`" @click="list.removeFilter(chip.id)">×</button>
        </span>
        <button type="button" class="vsa-link vsa-chips__clear" @click="list.resetFilters">清除筛选</button>
      </div>

      <div v-if="access.visible && selected.length > 0 && actions.batchActions.value.length > 0" class="vsa-batch" role="region" aria-label="批量操作">
        <span>已选 <span class="vsa-num">{{ selected.length }}</span> 项（本页）</span>
        <button
          v-for="action in actions.batchActions.value"
          :key="action.id"
          type="button"
          class="vsa-btn vsa-btn--small"
          :class="action.danger ? 'vsa-btn--danger' : 'vsa-btn--outline'"
          :disabled="actions.busyIds.value.length > 0"
          @click="runBatch(action)"
        >
          {{ action.label }}
        </button>
        <button type="button" class="vsa-link vsa-batch__clear" @click="selected = []">取消选择</button>
      </div>

      <div v-if="actions.batchResult.value" class="vsa-notice" :class="actions.batchResult.value.failed.length > 0 || actions.unknown.value.length > 0 ? 'vsa-notice--warning' : 'vsa-notice--success'" role="status">
        <span>
          「{{ actions.batchResult.value.action.label }}」成功 <span class="vsa-num">{{ actions.batchResult.value.ok }}</span> 项<template v-if="actions.batchResult.value.failed.length > 0">，失败 <span class="vsa-num">{{ actions.batchResult.value.failed.length }}</span> 项</template>
          <span v-for="group in failedGroups" :key="group.message" class="vsa-notice__line">{{ group.message }}：<span class="vsa-num">{{ group.ids }}</span></span>
        </span>
        <button v-if="actions.batchResult.value.failed.length > 0" type="button" class="vsa-notice__action" @click="retryFailed">重试失败的 {{ actions.batchResult.value.failed.length }} 项</button>
        <button type="button" class="vsa-notice__action" @click="actions.batchResult.value = null">知道了</button>
      </div>

      <div v-for="entry in actions.unknown.value" :key="entry.operation" class="vsa-notice vsa-notice--warning" role="alert">
        <span>「{{ entry.action.label }}」的结果尚未确认，不会自动重试。请刷新列表核实后再决定。</span>
        <button type="button" class="vsa-notice__action" @click="reload">刷新核实</button>
        <span class="vsa-notice__id vsa-num">{{ entry.id }} · 操作 {{ entry.operation }}</span>
        <button type="button" class="vsa-notice__action" @click="actions.acknowledge(entry)">确认核实</button>
      </div>

      <div v-if="access.visible && failure && !firstLoad" class="vsa-notice vsa-notice--warning" role="status">
        刷新失败，下面是 <span class="vsa-num">{{ timeText }}</span> 的数据。
        <button type="button" class="vsa-notice__action" @click="reload">重试</button>
        <span class="vsa-notice__id vsa-num">请求 {{ failure.requestId }}</span>
      </div>

      <div v-if="!access.visible" class="vsa-state" role="alert">
        <div class="vsa-state__title">没有权限查看{{ resource.label }}</div>
        <p class="vsa-state__text">
          需要能力 <span class="vsa-num">{{ access.required }}</span>。请联系管理员开通，或切换到有权限的工作区。
        </p>
        <RouterLink to="/" class="vsa-btn vsa-btn--outline">回到首页</RouterLink>
      </div>
      <div v-else-if="failure && firstLoad" class="vsa-state" role="alert">
        <div class="vsa-state__title">{{ resource.label }}列表没有加载出来</div>
        <p class="vsa-state__text">{{ failure.message }}</p>
        <button type="button" class="vsa-btn vsa-btn--outline" @click="reload">重试</button>
        <span class="vsa-state__id vsa-num">请求标识 {{ failure.requestId }}</span>
      </div>

      <div v-else-if="!showSkeleton && list.rows.value.length === 0 && hasFilters" class="vsa-state">
        <div class="vsa-state__title">没有符合条件的{{ resource.label }}</div>
        <p class="vsa-state__text">当前条件：{{ applied.map((a) => a.text).join('；') }}</p>
        <button type="button" class="vsa-btn vsa-btn--outline" @click="list.resetFilters">清除筛选</button>
      </div>

      <div v-else-if="!showSkeleton && list.rows.value.length === 0" class="vsa-state">
        <div class="vsa-state__title">{{ list.page.value > 1 ? '这一页没有数据' : `还没有${resource.label}` }}</div>
        <p class="vsa-state__text">{{ list.page.value > 1 ? '数据可能已经变化，回到第 1 页查看。' : primaryAction ? `点「${primaryAction.label}」添加第一条。` : '数据提供器返回了空列表。' }}</p>
        <button v-if="list.page.value > 1" type="button" class="vsa-btn vsa-btn--outline" @click="list.goTo(1)">回到第 1 页</button>
      </div>

      <template v-else>
        <SchemaTable
          :caption="`${resource.label}列表`"
          :columns="list.columns.value"
          :rows="list.rows.value"
          :identity="resource.identity"
          :format="format"
          :loading="showSkeleton"
          :skeleton-rows="Math.min(list.pageSize, 8)"
          :sort="list.sort.value"
          :selectable="actions.batchActions.value.length > 0"
          :selected="selected"
          :openable="hasDetail || actions.rowActions.value.some((a) => a.id === 'edit')"
          :actions-width="actionsWidth"
          :busy-ids="actions.busyIds.value"
          :compact="compact"
          @sort="list.setSort"
          @select="selected = $event"
          @open="openRecord"
        >
          <template v-if="actions.rowActions.value.length > 0" #actions="{ id }">
            <button
              v-for="action in actions.rowActions.value"
              :key="action.id"
              type="button"
              class="vsa-row-action"
              :class="{ 'is-danger': action.danger }"
              :disabled="actions.isRunning(action, id)"
              :aria-label="`${action.label} ${titleOf(id)}`"
              @click="actions.run(action, [id])"
            >
              {{ action.label }}
            </button>
          </template>
        </SchemaTable>
        <footer v-if="!showSkeleton" class="vsa-list__foot">
          <span>
            第 <span class="vsa-num">{{ list.rangeStart.value }}–{{ list.rangeEnd.value }}</span> 条<template v-if="list.total.value !== null">，共 <span class="vsa-num">{{ list.total.value }}</span> 条</template><template v-if="list.pageCount.value !== null">，<span class="vsa-num">{{ list.pageCount.value }}</span> 页</template>
          </span>
          <ListPager :page="list.page.value" :page-count="list.pageCount.value" :has-next="list.hasNext.value" :disabled="loading" @go="list.goTo" />
        </footer>
      </template>

      <button v-if="access.visible && primaryAction && compact" type="button" class="vsa-fab" :aria-label="primaryAction.label" @click="actions.run(primaryAction, [])">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>

    <EditDrawer ref="drawer" :target="target" :resource="resource" :provider="provider" :scope="list.scope.value" :confirm="confirm" @close="target = null" />
    <PanelDialog :target="panelTarget" :resource="resource" :provider="provider" :scope="list.scope.value" @close="panelTarget = null" @done="panelTarget = null" />
    <ConfirmDialog :confirm="confirm" />
  </section>
</template>

<style scoped>
.vsa-list {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 1360px;
}

/* 视图内容区（多个视图时是 tabpanel）：与外层同为一个纵向弹性容器，间距跟随外层。 */
.vsa-list__panel {
  display: flex;
  flex-direction: column;
  gap: inherit;
}

.vsa-list__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}

.vsa-list__titles {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vsa-list__context {
  font-size: 13px;
  color: var(--vsa-text-2);
}

.vsa-list__title {
  margin: 0;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
}

.vsa-list__meta {
  display: flex;
  align-items: center;
  gap: 16px;
}

.vsa-list__count {
  font-size: 13px;
  color: var(--vsa-text-2);
}

.vsa-list__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: var(--vsa-text-2);
}


.vsa-list__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 4px;
  border-bottom: 1px solid var(--vsa-divider);
}

.vsa-tabs {
  display: flex;
  gap: 4px;
  overflow-x: auto;
}

.vsa-tabs__tab {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: var(--vsa-text-2);
  font: inherit;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
}

.vsa-tabs__tab[aria-selected='true'] {
  color: var(--vsa-text);
  font-weight: 600;
  box-shadow: inset 0 -2px 0 var(--vsa-text);
}

.vsa-tabs__count {
  font-size: 12px;
  color: var(--vsa-text-2);
  font-weight: 400;
}

.vsa-list__toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  margin-left: auto;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: var(--vsa-text-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.vsa-list__toggle[aria-expanded='true'] {
  color: var(--vsa-text);
}

.vsa-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.vsa-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 4px 0 12px;
  border-radius: 15px;
  background: var(--vsa-surface);
  font-size: 13px;
}

.vsa-chip__remove {
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--vsa-text-2);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.vsa-chip__remove:hover {
  background: var(--vsa-bg);
  color: var(--vsa-text);
}

.vsa-chips__clear,
.vsa-batch__clear {
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.vsa-batch {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-row-selected);
  font-size: 13px;
}

.vsa-notice__line {
  display: block;
  margin-top: 2px;
  color: var(--vsa-text-2);
}

.vsa-row-action {
  padding: 0;
  border: 0;
  background: none;
  color: var(--vsa-link);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.vsa-row-action.is-danger {
  color: var(--vsa-danger);
}

.vsa-row-action:disabled {
  color: var(--vsa-disabled);
  cursor: progress;
}

.vsa-fab {
  position: fixed;
  right: 20px;
  bottom: calc(92px + env(safe-area-inset-bottom));
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border: 0;
  border-radius: 28px;
  background: var(--vsa-primary);
  color: var(--vsa-on-primary);
  box-shadow: var(--vsa-shadow-overlay);
  cursor: pointer;
}

@media (max-width: 767px) {
  .vsa-list {
    gap: 16px;
  }

  .vsa-list__title {
    font-size: 24px;
  }

  .vsa-tabs__tab,
  .vsa-list__toggle {
    height: 44px;
  }

  .vsa-row-action {
    min-height: 44px;
  }
}
</style>
