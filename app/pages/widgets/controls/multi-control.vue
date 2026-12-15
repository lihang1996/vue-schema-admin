<script setup lang="ts">
import { computed } from 'vue'
import type { EnumOption } from '../../../../core/types'
import type { ControlEmits, ControlProps } from './contract'

/**
 * 多选枚举：一组可勾选的胶囊（原生 checkbox，键盘空格切换）。
 * 表单中全部取消得到空数组（表示清空）；筛选中全部取消等于不限。
 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const options = computed<readonly EnumOption[]>(() => props.options ?? (props.field.kind === 'enum' ? props.field.options : []))
const selected = computed(() => (Array.isArray(props.value) ? (props.value as string[]) : []))
const locked = computed(() => props.disabled || props.readonly)

function toggle(value: string, on: boolean): void {
  const next = on ? [...selected.value, value] : selected.value.filter((item) => item !== value)
  const ordered = options.value.map((o) => o.value).filter((v) => next.includes(v))
  const kept = next.filter((v) => !ordered.includes(v))
  const result = [...ordered, ...kept]
  emit('update:value', props.mode === 'filter' && result.length === 0 ? undefined : result)
}
</script>

<template>
  <div
    :id="props.id"
    class="vsa-choices"
    role="group"
    :aria-labelledby="`${props.id}-label`"
    :aria-describedby="props.describedby"
    :aria-invalid="props.invalid || undefined"
  >
    <label v-for="option in options" :key="option.value" class="vsa-choice" :class="{ 'is-on': selected.includes(option.value), 'is-disabled': locked }">
      <input
        type="checkbox"
        :value="option.value"
        :checked="selected.includes(option.value)"
        :disabled="locked"
        @change="toggle(option.value, ($event.target as HTMLInputElement).checked)"
        @blur="emit('blur')"
      />
      {{ option.label }}
    </label>
    <span v-if="options.length === 0" class="vsa-field__help">{{ props.busy ? '正在加载候选…' : '暂无可选项' }}</span>
  </div>
</template>
