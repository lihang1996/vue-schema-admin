<script setup lang="ts">
import { computed } from 'vue'
import type { EnumOption } from '../../../../core/types'
import type { ControlEmits, ControlProps } from './contract'

/**
 * 单选枚举，用原生 select（键盘、读屏、手机都可用）。
 * 已下线的值在旧记录中仍显示，但不能新选；远程候选加载中或失败时明确说明，不显示成「没有候选项」。
 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const options = computed<readonly EnumOption[]>(() => props.options ?? (props.field.kind === 'enum' ? props.field.options : []))
const current = computed(() => (typeof props.value === 'string' ? props.value : ''))
const retired = computed(() => current.value !== '' && !options.value.some((o) => o.value === current.value))
const retiredLabel = computed(() => (props.field.kind === 'enum' ? (props.field.options.find((o) => o.value === current.value)?.label ?? current.value) : current.value))
const placeholder = computed(() => {
  if (props.busy) return '正在加载候选…'
  if (props.loadError) return '候选没有加载出来'
  if (props.mode === 'filter') return '不限'
  if (props.options && props.options.length === 0) return '暂无可选项'
  return '请选择'
})

function change(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  emit('update:value', value === '' ? (props.mode === 'filter' ? undefined : null) : value)
}
</script>

<template>
  <div class="vsa-select">
    <select
      :id="props.id"
      class="vsa-input"
      :value="current"
      :disabled="props.disabled || props.readonly"
      :aria-required="props.required || undefined"
      :aria-invalid="props.invalid || undefined"
      :aria-describedby="props.describedby"
      :aria-busy="props.busy || undefined"
      @change="change"
      @blur="emit('blur')"
    >
      <option value="">{{ placeholder }}</option>
      <option v-if="retired" :value="current" disabled>{{ retiredLabel }}（已下线）</option>
      <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
    <button v-if="props.loadError" type="button" class="vsa-select__retry vsa-link" @click="emit('retry')">重试加载</button>
  </div>
</template>

<style scoped>
.vsa-select {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vsa-select__retry {
  flex: none;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
</style>
