<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ADMIN_CONTEXT, createId } from '../../../common/context'
import { readPage, writePage } from '../../../common/query'
import type { DataProvider, ListResult } from '../../../provider'
import SchemaTable from '../../../widgets/schema-table/schema-table.vue'

/**
 * 资源列表页。状态：首次加载（骨架）→ 有数据 / 空 / 首次失败（重试 + 请求标识）；
 * 刷新失败时保留旧数据并标注数据时间（ui-design.md §8 第 9 条）。主动取消不提示错误。
 */
const props = defineProps<{ resourceId: string }>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] resource-view 必须在 createAdminApp 创建的应用中使用')
const admin = ctx

const route = useRoute()
const router = useRouter()

const resource = computed(() => {
  const found = admin.model.resources.find((item) => item.id === props.resourceId)
  if (!found) throw new Error(`[vsa] 未知资源 "${props.resourceId}"`)
  return found
})
const provider = computed<DataProvider>(() => {
  const found = admin.providers.get(resource.value.provider)
  if (!found) throw new Error(`[vsa] 资源 "${props.resourceId}" 缺少数据提供器 "${resource.value.provider}"`)
  return found
})

const pageSize = admin.config.pageSize
const page = computed(() => readPage(route.query))
const result = shallowRef<ListResult<Record<string, unknown>> | null>(null)
const loadedAt = ref<Date | null>(null)
const loading = ref(false)
const failure = shallowRef<{ message: string; requestId: string } | null>(null)

let controller: AbortController | null = null

async function load(): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  const requestId = createId('req')
  loading.value = true
  failure.value = null
  try {
    const next = await provider.value.list(
      { page: page.value, pageSize },
      { appId: admin.appId, locale: admin.config.locale, timeZone: admin.config.timeZone, signal: current.signal, requestId },
    )
    if (current.signal.aborted) return
    if (!next || !Array.isArray(next.rows)) throw new Error('list 必须返回 { rows: [], total }')
    result.value = next
    loadedAt.value = new Date()
  } catch (error) {
    if (current.signal.aborted) return
    failure.value = { message: error instanceof Error ? error.message : String(error), requestId }
    console.error(`[vsa] ${resource.value.label}列表加载失败（请求 ${requestId}）`, error)
  } finally {
    if (controller === current) {
      loading.value = false
      controller = null
    }
  }
}

watch(
  () => [props.resourceId, page.value] as const,
  ([id], previous) => {
    if (previous && previous[0] !== id) {
      result.value = null
      loadedAt.value = null
    }
    void load()
  },
  { immediate: true },
)

onBeforeUnmount(() => controller?.abort())

const rows = computed(() => result.value?.rows ?? [])
const total = computed(() => result.value?.total ?? null)
const firstLoad = computed(() => result.value === null)
const showSkeleton = computed(() => firstLoad.value && failure.value === null)
const rangeStart = computed(() => (rows.value.length === 0 ? 0 : (page.value - 1) * pageSize + 1))
const rangeEnd = computed(() => (page.value - 1) * pageSize + rows.value.length)
const hasNext = computed(() => (total.value === null ? rows.value.length === pageSize : rangeEnd.value < total.value))
const hasPrevious = computed(() => page.value > 1)

const timeText = computed(() =>
  loadedAt.value
    ? new Intl.DateTimeFormat(admin.config.locale, { timeZone: admin.config.timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(loadedAt.value)
    : '',
)

function goTo(target: number): void {
  void router.push({ query: writePage(route.query, target) })
}
</script>

<template>
  <section class="vsa-list" :aria-labelledby="`vsa-title-${resource.id}`">
    <header class="vsa-list__head">
      <div class="vsa-list__titles">
        <div class="vsa-list__context">{{ admin.config.title }} · {{ resource.label }}</div>
        <h1 :id="`vsa-title-${resource.id}`" class="vsa-list__title">{{ resource.label }}</h1>
      </div>
      <div class="vsa-list__meta">
        <span v-if="total !== null" class="vsa-list__count">共 <span class="vsa-num">{{ total }}</span> 条</span>
        <button type="button" class="vsa-btn vsa-btn--outline" :disabled="loading" @click="load">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
          刷新
        </button>
      </div>
    </header>

    <div v-if="failure && !firstLoad" class="vsa-notice vsa-notice--warning" role="status">
      刷新失败，下面是 <span class="vsa-num">{{ timeText }}</span> 的数据。
      <button type="button" class="vsa-notice__action" @click="load">重试</button>
      <span class="vsa-notice__id vsa-num">请求 {{ failure.requestId }}</span>
    </div>

    <div v-if="failure && firstLoad" class="vsa-state" role="alert">
      <div class="vsa-state__title">{{ resource.label }}列表没有加载出来</div>
      <p class="vsa-state__text">{{ failure.message }}</p>
      <button type="button" class="vsa-btn vsa-btn--outline" @click="load">重试</button>
      <span class="vsa-state__id vsa-num">请求标识 {{ failure.requestId }}</span>
    </div>

    <div v-else-if="!showSkeleton && rows.length === 0" class="vsa-state">
      <div class="vsa-state__title">{{ page > 1 ? '这一页没有数据' : `还没有${resource.label}` }}</div>
      <p class="vsa-state__text">{{ page > 1 ? '数据可能已经变化，回到第 1 页查看。' : '数据提供器返回了空列表。' }}</p>
      <button v-if="page > 1" type="button" class="vsa-btn vsa-btn--outline" @click="goTo(1)">回到第 1 页</button>
    </div>

    <template v-else>
      <SchemaTable
        :caption="`${resource.label}列表`"
        :columns="resource.scenes.list"
        :rows="rows"
        :identity="resource.identity"
        :format="{ locale: admin.config.locale, timeZone: admin.config.timeZone }"
        :loading="showSkeleton"
        :skeleton-rows="Math.min(pageSize, 8)"
      />
      <footer v-if="!showSkeleton" class="vsa-list__foot">
        <span>
          第 <span class="vsa-num">{{ rangeStart }}–{{ rangeEnd }}</span> 条<template v-if="total !== null">，共 <span class="vsa-num">{{ total }}</span> 条</template>
        </span>
        <nav class="vsa-pager" aria-label="分页">
          <button type="button" class="vsa-pager__btn" :disabled="!hasPrevious || loading" @click="goTo(page - 1)">← 上一页</button>
          <span class="vsa-pager__page vsa-num" aria-current="page">第 {{ page }} 页</span>
          <button type="button" class="vsa-pager__btn" :disabled="!hasNext || loading" @click="goTo(page + 1)">下一页 →</button>
        </nav>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.vsa-list {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 1360px;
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

.vsa-pager {
  display: flex;
  align-items: center;
  gap: 4px;
}

.vsa-pager__page {
  padding: 0 8px;
  color: var(--vsa-text);
}

.vsa-pager__btn {
  min-height: 36px;
  padding: 0 10px;
  border: 0;
  border-radius: 18px;
  background: transparent;
  color: var(--vsa-link);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}

.vsa-pager__btn:hover:not(:disabled) {
  background: var(--vsa-surface);
}

.vsa-pager__btn:disabled {
  color: var(--vsa-disabled);
  cursor: default;
}

.vsa-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 72px 24px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
  text-align: center;
}

.vsa-state__title {
  font-size: 16px;
  font-weight: 600;
}

.vsa-state__text {
  margin: 0 0 8px;
  max-width: 460px;
  font-size: 13px;
  color: var(--vsa-text-2);
}

.vsa-state__id {
  font-size: 12px;
  color: var(--vsa-text-2);
}

.vsa-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-radius: var(--vsa-radius-input);
  font-size: 13px;
}

.vsa-notice--warning {
  background: var(--vsa-warning-bg);
  color: var(--vsa-text);
}

.vsa-notice__action {
  border: 0;
  background: transparent;
  color: var(--vsa-link);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 0 4px;
}

.vsa-notice__id {
  margin-left: auto;
  font-size: 12px;
  color: var(--vsa-text-2);
}
</style>
