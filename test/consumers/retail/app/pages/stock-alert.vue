<script setup lang="ts">
import { computed } from 'vue'
import { useAdminPage } from '@lh199.123/vue-schema-admin/pages'

interface Product {
  id: string
  name: string
  stock: number
  status: string
}

/** 自定义页面：数据仍走同一个 provider 与查询层，切换工作区或换号后自动重新读取。 */
const page = useAdminPage<Product>()
const query = page.useQuery(
  () => ['alerts'],
  (ctx) =>
    page.provider.list(
      { page: 1, pageSize: 100, filters: [{ field: 'status', op: 'in', value: ['low', 'out'] }], sort: [{ field: 'stock', dir: 'asc' }], cursor: null },
      ctx,
    ),
)
const rows = computed(() => query.state.value.data?.rows ?? [])
const out = computed(() => rows.value.filter((r) => r.stock === 0))
const low = computed(() => rows.value.filter((r) => r.stock > 0))
const workspace = computed(() => page.session.state.workspace?.label ?? page.config.title)
</script>

<template>
  <section class="alert" aria-labelledby="alert-title">
    <header class="alert__head">
      <div class="alert__context">{{ workspace }} · 自定义页面</div>
      <h1 id="alert-title" class="alert__title">{{ page.resource.label }}</h1>
    </header>

    <div v-if="query.state.value.status === 'loading'" class="alert__empty" role="status">正在读取库存…</div>
    <div v-else-if="query.state.value.status === 'error'" class="alert__empty" role="alert">
      读取失败。<button type="button" class="vsa-btn vsa-btn--outline" @click="query.refetch()">重试</button>
    </div>
    <template v-else>
      <div class="alert__stats">
        <div class="alert__stat alert__stat--danger">
          <span class="alert__stat-label">缺货</span>
          <span class="alert__stat-value">{{ out.length }}</span>
        </div>
        <div class="alert__stat alert__stat--warning">
          <span class="alert__stat-label">低库存</span>
          <span class="alert__stat-value">{{ low.length }}</span>
        </div>
      </div>
      <p v-if="rows.length === 0" class="alert__empty">没有需要补货的商品。</p>
      <ul v-else class="alert__list">
        <li v-for="row in rows" :key="row.id" class="alert__row">
          <span class="alert__name">{{ row.name }}</span>
          <span class="alert__id">{{ row.id }}</span>
          <span class="alert__stock" :class="row.stock === 0 ? 'is-out' : 'is-low'">{{ row.stock === 0 ? '缺货' : `剩 ${row.stock}` }}</span>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.alert {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 960px;
}

.alert__context {
  color: var(--vsa-text-2);
  font-size: 13px;
}

.alert__title {
  margin: 8px 0 0;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.25;
}

.alert__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.alert__stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 20px;
  border: 1px solid var(--vsa-border);
  border-left-width: 4px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.alert__stat--danger {
  border-left-color: var(--vsa-danger);
}

.alert__stat--warning {
  border-left-color: var(--vsa-warning-bar);
}

.alert__stat-label {
  color: var(--vsa-text-2);
  font-size: 13px;
}

.alert__stat-value {
  font-family: var(--vsa-font-num);
  font-size: 32px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.alert__list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--vsa-border);
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.alert__row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 16px;
  min-height: 52px;
  padding: 0 20px;
}

.alert__row + .alert__row {
  border-top: 1px solid var(--vsa-divider);
}

.alert__id {
  color: var(--vsa-text-2);
  font-family: var(--vsa-font-num);
  font-size: 13px;
}

.alert__stock {
  min-width: 64px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 13px;
  text-align: center;
}

.alert__stock.is-out {
  color: var(--vsa-danger);
  background: color-mix(in srgb, var(--vsa-danger) 12%, transparent);
}

.alert__stock.is-low {
  color: var(--vsa-warning);
  background: var(--vsa-warning-bg);
}

.alert__empty {
  color: var(--vsa-text-2);
}
</style>
