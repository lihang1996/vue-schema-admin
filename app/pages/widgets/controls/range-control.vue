<script setup lang="ts">
import { computed } from 'vue'
import type { RangeValue } from '../../../../core/query'
import type { ControlEmits, ControlProps } from './contract'
import DatetimeControl from './datetime-control.vue'
import NumberControl from './number-control.vue'

/** 区间筛选：两端各一个输入，可只填一端。整数与金额含边界；时间为日历日期。 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const range = computed<RangeValue>(() => {
  const v = props.value
  return typeof v === 'object' && v !== null && 'from' in v && 'to' in v ? (v as RangeValue) : { from: null, to: null }
})
const Part = computed(() => (props.field.kind === 'datetime' ? DatetimeControl : NumberControl))

function update(side: 'from' | 'to', value: unknown): void {
  const next = { ...range.value, [side]: value === undefined ? null : value }
  emit('update:value', next.from === null && next.to === null ? undefined : next)
}
</script>

<template>
  <div class="vsa-range" role="group" :aria-labelledby="`${props.id}-label`">
    <component
      :is="Part"
      v-bind="props"
      :id="props.id"
      :value="range.from"
      mode="filter"
      :aria-label="`${props.field.label}起点`"
      @update:value="update('from', $event)"
    />
    <span class="vsa-range__sep" aria-hidden="true">至</span>
    <component
      :is="Part"
      v-bind="props"
      :id="`${props.id}-to`"
      :value="range.to"
      mode="filter"
      :aria-label="`${props.field.label}终点`"
      @update:value="update('to', $event)"
    />
  </div>
</template>
