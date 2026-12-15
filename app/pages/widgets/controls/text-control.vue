<script setup lang="ts">
import { computed } from 'vue'
import type { ControlEmits, ControlProps } from './contract'

/**
 * 文本与标识。筛选中的 id「属于」条件按逗号、空格或换行拆成列表；标识一律按字符串处理，保留前导零。
 * 表单中清空得到空字符串（是否允许由字段规则决定），筛选中清空等于不限。
 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const list = computed(() => props.mode === 'filter' && props.op === 'in')
const text = computed(() => {
  if (Array.isArray(props.value)) return props.value.join(', ')
  return typeof props.value === 'string' ? props.value : ''
})

function input(event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  if (list.value) {
    const items = raw.split(/[\s,，]+/).filter((item) => item !== '')
    emit('update:value', items.length > 0 ? items : undefined)
    return
  }
  if (props.mode === 'filter') emit('update:value', raw.trim() === '' ? undefined : raw.trim())
  else emit('update:value', raw)
}
</script>

<template>
  <input
    :id="props.id"
    class="vsa-input"
    type="text"
    :value="text"
    :disabled="props.disabled"
    :readonly="props.readonly"
    :aria-required="props.required || undefined"
    :aria-invalid="props.invalid || undefined"
    :aria-describedby="props.describedby"
    :placeholder="list ? '多个值用逗号分隔' : undefined"
    autocomplete="off"
    @input="input"
    @blur="emit('blur')"
  />
</template>
