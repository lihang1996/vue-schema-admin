<script setup lang="ts">
import { computed, inject, provide, ref, shallowRef, watch } from 'vue'
import type { CompiledResource } from '../../../../core/types'
import { ADMIN_CONTEXT, createId } from '../../common/context'
import { isCanceled } from '../../common/query'
import { PANEL_HOST, type PanelHost } from '../../common/use-panel'
import { useQuery } from '../../common/use-query'
import type { DataProvider } from '../../provider'
import OverlayPanel from '../../widgets/overlay/overlay-panel.vue'
import { messageOf, requestIdOf } from './resource-view/write'

/**
 * 动作面板的对话框（ui-design §6 对话框、§8 第 6 条）：框架负责读取记录、焦点、关闭与失效，
 * 业务组件负责参数、预览、提交与核实。关闭后焦点回到触发按钮（OverlayPanel）。
 */
export interface PanelTarget {
  readonly action: { readonly id: string; readonly label: string; readonly panel: string }
  readonly id: string | null
}

const props = defineProps<{ target: PanelTarget | null; resource: CompiledResource; provider: DataProvider; scope: readonly unknown[] }>()
const emit = defineEmits<{ close: []; done: [operation: string | null] }>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] panel-dialog 必须在 createAdminApp 创建的应用中使用')
const admin = ctx

const busy = ref(false)
const footer = ref<HTMLElement | null>(null)
const component = computed(() => (props.target ? (admin.panels.get(props.target.action.panel) ?? null) : null))

// 与详情页、编辑抽屉同一个键，打开面板时向服务端确认最新版本。
const record = useQuery(
  admin.queries,
  () => [...props.scope, 'one', props.target?.id ?? null],
  async ({ signal }) => {
    const id = props.target?.id
    const getOne = props.provider.getOne
    if (!id || !getOne) return null
    const [, , generation] = admin.session.partition()
    return getOne.call(props.provider, id, { appId: admin.appId, workspace: admin.session.state.workspace?.id ?? null, generation, request: admin.request, locale: admin.config.locale, timeZone: admin.config.timeZone, signal, requestId: createId('req') })
  },
  () => props.target !== null && props.target.id !== null && admin.session.active,
  { staleTime: 0 },
)
watch(
  () => props.target,
  (next) => {
    busy.value = false
    if (next?.id) void record.refetch()
  },
)

const state = computed(() => record.state.value)
const ready = computed(() => props.target !== null && (props.target.id === null || !props.provider.getOne || state.value.data !== undefined))
const loadError = computed(() => {
  const { status, error } = state.value
  if (status !== 'error' || isCanceled(error)) return null
  return { message: messageOf(error), requestId: requestIdOf(error, '') }
})

const recordRef = computed(() => (state.value.data?.record ?? null) as Readonly<Record<string, unknown>> | null)
const versionRef = computed(() => {
  const v = state.value.data?.version
  return v === undefined || v === null ? null : String(v)
})
const title = computed(() => props.target?.action.label ?? '')
const eyebrow = computed(() => (props.target?.id ? [props.target.id, versionRef.value !== null ? `版本 ${versionRef.value}` : null].filter(Boolean).join(' · ') : null))

const host: PanelHost = {
  get resourceId() {
    return props.resource.id
  },
  get recordId() {
    return props.target?.id ?? null
  },
  record: recordRef,
  version: versionRef,
  get action() {
    return props.target ? { id: props.target.action.id, label: props.target.action.label } : null
  },
  done({ message, operation = null }) {
    busy.value = false
    admin.queries.invalidate([...props.scope])
    admin.notifier.info(message, 'success', operation)
    emit('done', operation)
  },
  close() {
    if (!busy.value) emit('close')
  },
  setBusy(next) {
    busy.value = next
  },
  footer,
}
provide(PANEL_HOST, host)
const panelKey = shallowRef(0)
watch(
  () => props.target,
  () => (panelKey.value += 1),
)
</script>

<template>
  <OverlayPanel :open="props.target !== null" kind="dialog" :title="title" :eyebrow="eyebrow" :busy="busy" @close="host.close()">
    <div v-if="loadError" class="vsa-notice vsa-notice--danger" role="alert">
      没能读取这条记录：{{ loadError.message }}
      <span v-if="loadError.requestId" class="vsa-num">（请求 {{ loadError.requestId }}）</span>
      <button type="button" class="vsa-notice__action" @click="record.refetch()">重试</button>
    </div>
    <p v-else-if="!ready" class="vsa-panel-loading" role="status">正在读取最新数据…</p>
    <component :is="component" v-else-if="component" :key="panelKey" :resource-id="props.resource.id" :record-id="props.target?.id ?? null" />
    <template #footer>
      <div ref="footer" class="vsa-panel-dialog__foot" />
    </template>
  </OverlayPanel>
</template>

<style scoped>
.vsa-panel-dialog__foot {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  width: 100%;
}

.vsa-panel-dialog__foot:empty {
  display: none;
}

.vsa-panel-loading {
  margin: 8px 0 0;
  color: var(--vsa-text-2);
}
</style>
