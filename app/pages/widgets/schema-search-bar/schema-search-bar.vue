<script setup lang="ts">
import { computed, inject, ref, useId, watch } from 'vue'
import { compactFilters, validateFilters, type FilterValues } from '../../../../core/query'
import type { RuleError } from '../../../../core/rules'
import type { FilterPlanItem } from '../../../../core/types'
import { ADMIN_CONTEXT } from '../../common/context'

/**
 * 筛选栏（technical-design §4.4、ui-design §8 第 2 条）：输入过程中不查询；提交时全部条件一起校验，
 * 合法才发出 apply；重置发出 reset，由调用方恢复视图默认（宿主强制的范围不在这里，不会被清掉）。
 */
const props = defineProps<{
  items: readonly FilterPlanItem[]
  /** 已应用的条件；地址栏前进后退改变它时，草稿同步回已应用的值。 */
  applied: FilterValues
}>()
const emit = defineEmits<{ apply: [values: Record<string, unknown>]; reset: [] }>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] schema-search-bar 必须在 createAdminApp 创建的应用中使用')
const admin = ctx
const prefix = useId()

const draft = ref<Record<string, unknown>>({ ...props.applied })
const errors = ref<Record<string, RuleError>>({})
watch(
  () => props.applied,
  (applied) => {
    draft.value = { ...applied }
    errors.value = {}
  },
)

const dirty = computed(() => JSON.stringify(compactFilters(draft.value)) !== JSON.stringify(compactFilters(props.applied)))

function control(item: FilterPlanItem) {
  const found = admin.controls.resolve(item.control)
  if (!found) throw new Error(`[vsa] 筛选 "${item.id}" 的控件 "${item.control}" 没有注册`)
  return found
}

function set(id: string, value: unknown): void {
  // 直接基于 ref 的当前值合并，同一帧内连续修改不会互相覆盖。
  draft.value = { ...draft.value, [id]: value }
}

function submit(): void {
  errors.value = validateFilters(props.items, draft.value)
  if (Object.keys(errors.value).length > 0) return
  emit('apply', compactFilters(draft.value))
}

function reset(): void {
  draft.value = {}
  errors.value = {}
  emit('reset')
}
</script>

<template>
  <form class="vsa-search" role="search" :aria-label="'筛选条件'" novalidate @submit.prevent="submit">
    <div class="vsa-search__grid">
      <div v-for="item in props.items" :key="item.id" class="vsa-field" :class="{ 'is-wide': item.control === 'range' || item.control === 'multi-select' }">
        <label :id="`${prefix}-${item.id}-label`" class="vsa-field__label" :for="`${prefix}-${item.id}`">
          {{ item.label }}
          <span v-if="item.required" class="vsa-field__required" aria-hidden="true">*</span>
          <span v-if="item.required" class="vsa-visually-hidden">（必填）</span>
        </label>
        <component
          :is="control(item)"
          :id="`${prefix}-${item.id}`"
          :field="item.field"
          :value="draft[item.id]"
          mode="filter"
          :op="item.op"
          :required="item.required"
          :invalid="Boolean(errors[item.id])"
          :describedby="errors[item.id] ? `${prefix}-${item.id}-error` : undefined"
          :locale="admin.config.locale"
          :time-zone="admin.config.timeZone"
          :workspace="admin.session.state.workspace?.id ?? null"
          @update:value="set(item.id, $event)"
        />
        <span v-if="errors[item.id]" :id="`${prefix}-${item.id}-error`" class="vsa-field__error">{{ errors[item.id]?.message }}</span>
      </div>
    </div>
    <div class="vsa-search__actions">
      <span v-if="dirty" class="vsa-search__hint" role="status">条件已修改，点「查询」后生效</span>
      <button type="button" class="vsa-btn vsa-btn--quiet" @click="reset">重置</button>
      <button type="submit" class="vsa-btn vsa-btn--primary">查询</button>
    </div>
  </form>
</template>

<style scoped>
.vsa-search {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 24px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.vsa-search__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px 20px;
}

.vsa-search__grid .is-wide {
  grid-column: span 2;
}

.vsa-search__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.vsa-search__hint {
  margin-right: auto;
  font-size: 13px;
  color: var(--vsa-text-2);
}

@media (max-width: 767px) {
  .vsa-search {
    padding: 16px;
  }

  .vsa-search__grid .is-wide {
    grid-column: auto;
  }
}
</style>
