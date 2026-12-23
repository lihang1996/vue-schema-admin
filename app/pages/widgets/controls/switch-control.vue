<script setup lang="ts">
import { computed } from 'vue'
import type { ControlEmits, ControlProps } from './contract'

/**
 * 布尔。表单中为开关（role="switch"）；筛选中为「不限 / 是 / 否」三段，选「否」提交 false。
 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const texts = computed(() => (props.field.kind === 'boolean' ? { yes: props.field.trueText ?? '是', no: props.field.falseText ?? '否' } : { yes: '是', no: '否' }))
const segments = computed(() => [
  { key: 'any', label: '不限', value: undefined },
  { key: 'yes', label: texts.value.yes, value: true },
  { key: 'no', label: texts.value.no, value: false },
])
</script>

<template>
  <div v-if="props.mode === 'filter'" :id="props.id" class="vsa-segment" role="radiogroup" :aria-labelledby="`${props.id}-label`" :aria-describedby="props.describedby">
    <label v-for="segment in segments" :key="segment.key" class="vsa-choice" :class="{ 'is-on': props.value === segment.value }">
      <input type="radio" :name="props.id" :checked="props.value === segment.value" :disabled="props.disabled" @change="emit('update:value', segment.value)" />
      {{ segment.label }}
    </label>
  </div>
  <label v-else class="vsa-switch">
    <input
      :id="props.id"
      type="checkbox"
      role="switch"
      :checked="props.value === true"
      :aria-checked="props.value === true"
      :disabled="props.disabled || props.readonly"
      :aria-describedby="props.describedby"
      @change="emit('update:value', ($event.target as HTMLInputElement).checked)"
      @blur="emit('blur')"
    />
    <span class="vsa-switch__track" aria-hidden="true" />
    <span>{{ props.value === true ? texts.yes : props.value === false ? texts.no : '未设置' }}</span>
  </label>
</template>
