<script setup lang="ts">
import { computed } from 'vue'
import { isoToLocal, localToIso } from '../../../../core/time'
import type { ControlEmits, ControlProps } from './contract'

/**
 * 时间。表单中为时间点：按实例的业务时区显示与解释，提交带偏移的 ISO 文本。
 * 筛选中为日历日期（YYYY-MM-DD），全天范围由查询层按业务时区转左闭右开。
 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const local = computed(() => {
  if (typeof props.value !== 'string') return ''
  return props.mode === 'filter' ? props.value : (isoToLocal(props.value, props.timeZone) ?? '')
})

function input(event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  if (raw === '') {
    emit('update:value', props.mode === 'filter' ? undefined : null)
    return
  }
  emit('update:value', props.mode === 'filter' ? raw : localToIso(raw, props.timeZone))
}
</script>

<template>
  <input
    :id="props.id"
    class="vsa-input vsa-num"
    :type="props.mode === 'filter' ? 'date' : 'datetime-local'"
    :value="local"
    :disabled="props.disabled"
    :readonly="props.readonly"
    :aria-required="props.required || undefined"
    :aria-invalid="props.invalid || undefined"
    :aria-describedby="props.describedby"
    @change="input"
    @blur="emit('blur')"
  />
</template>
