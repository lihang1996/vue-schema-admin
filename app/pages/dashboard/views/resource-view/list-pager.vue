<script setup lang="ts">
import { computed } from 'vue'

/**
 * 分页：知道总数时显示页码按钮（首页、末页、当前页前后各一页，其余省略）；
 * 不知道总数（含游标接口）时只有上一页 / 下一页，不虚构总页数（D03）。
 */
const props = defineProps<{
  page: number
  pageCount: number | null
  hasNext: boolean
  disabled: boolean
}>()
const emit = defineEmits<{ go: [page: number] }>()

const items = computed<(number | 'gap')[]>(() => {
  const count = props.pageCount
  if (count === null) return []
  const keep = new Set([1, count, props.page - 1, props.page, props.page + 1].filter((n) => n >= 1 && n <= count))
  const out: (number | 'gap')[] = []
  let last = 0
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - last > 1) out.push('gap')
    out.push(n)
    last = n
  }
  return out
})
</script>

<template>
  <nav class="vsa-pager" aria-label="分页">
    <button type="button" class="vsa-pager__btn" :disabled="props.page <= 1 || props.disabled" @click="emit('go', props.page - 1)">← 上一页</button>
    <template v-if="props.pageCount !== null">
      <template v-for="(item, index) in items" :key="`${item}-${index}`">
        <span v-if="item === 'gap'" class="vsa-pager__gap" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          class="vsa-pager__num vsa-num"
          :class="{ 'is-current': item === props.page }"
          :aria-current="item === props.page ? 'page' : undefined"
          :aria-label="`第 ${item} 页`"
          :disabled="props.disabled && item !== props.page"
          @click="item !== props.page && emit('go', item)"
        >
          {{ item }}
        </button>
      </template>
    </template>
    <span v-else class="vsa-pager__page vsa-num" aria-current="page">第 {{ props.page }} 页</span>
    <button type="button" class="vsa-pager__btn" :disabled="!props.hasNext || props.disabled" @click="emit('go', props.page + 1)">下一页 →</button>
  </nav>
</template>

<style scoped>
.vsa-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.vsa-pager__page {
  padding: 0 8px;
  color: var(--vsa-text);
}

.vsa-pager__gap {
  padding: 0 4px;
}

.vsa-pager__btn,
.vsa-pager__num {
  min-height: 36px;
  min-width: 36px;
  padding: 0 10px;
  border: 0;
  border-radius: 18px;
  background: transparent;
  color: var(--vsa-link);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}

.vsa-pager__num {
  color: var(--vsa-text-2);
}

.vsa-pager__num.is-current {
  background: var(--vsa-text);
  color: var(--vsa-surface);
  cursor: default;
}

.vsa-pager__btn:hover:not(:disabled),
.vsa-pager__num:hover:not(:disabled, .is-current) {
  background: var(--vsa-surface);
}

.vsa-pager__btn:disabled {
  color: var(--vsa-disabled);
  cursor: default;
}

@media (max-width: 767px) {
  .vsa-pager__btn,
  .vsa-pager__num {
    min-height: 44px;
    min-width: 44px;
  }
}
</style>
