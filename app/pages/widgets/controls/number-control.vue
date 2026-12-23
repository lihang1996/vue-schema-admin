<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { invalidInput, isInvalidInput } from '../../../../core/form'
import { currencySymbol, minorToText, parseMinorUnits } from '../../../../core/format'
import type { ControlEmits, ControlProps } from './contract'

/**
 * 整数与金额。输入框保留用户原文；能解析时发出数值（金额为最小单位），解析不了时发出带原因的无效输入，
 * 由表单统一报错。超精度不截断（「49.905」报错，不会存成 4990 或 4991）。
 *
 * 金额分支的根节点是带币种的外层容器：传入的 aria-label 等属性必须落到里面的输入框上，
 * 所以关闭自动透传，在两个分支的输入框上显式绑定 $attrs。
 */
defineOptions({ inheritAttrs: false })

const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()

const money = computed(() => (props.field.kind === 'money' ? props.field : null))

function show(value: unknown): string {
  if (isInvalidInput(value)) return value.text
  if (typeof value !== 'number') return ''
  return money.value ? minorToText(value, money.value.scale) : String(value)
}

const text = ref(show(props.value))
watch(
  () => props.value,
  (value) => {
    // 外部改值（重置、冲突重建）时同步；自己发出的值解析回来与原文一致时不打断输入。
    if (!sameAsText(value)) text.value = show(value)
  },
)

function parse(raw: string): unknown {
  const trimmed = raw.trim()
  if (trimmed === '') return props.mode === 'filter' ? undefined : null
  const label = props.field.label
  if (money.value) {
    const parsed = parseMinorUnits(trimmed, money.value.scale)
    if (parsed.ok) return parsed.value
    if (parsed.reason === 'precision') return invalidInput(raw, `${label}最多保留 ${money.value.scale} 位小数，不会自动截断`)
    if (parsed.reason === 'range') return invalidInput(raw, `${label}超出可表示的范围`)
    return invalidInput(raw, `${label}只能填写数字，例如 49.90`)
  }
  if (!/^-?\d+$/.test(trimmed)) return invalidInput(raw, `${label}只能填写整数`)
  const n = Number(trimmed)
  return Number.isSafeInteger(n) ? n : invalidInput(raw, `${label}超出可表示的范围`)
}

function sameAsText(value: unknown): boolean {
  const parsed = parse(text.value)
  if (isInvalidInput(parsed) && isInvalidInput(value)) return parsed.text === value.text
  return Object.is(parsed, value) || (parsed === null && value === undefined)
}

function input(event: Event): void {
  text.value = (event.target as HTMLInputElement).value
  emit('update:value', parse(text.value))
}
</script>

<template>
  <div v-if="money" class="vsa-affix" :class="{ 'is-invalid': props.invalid, 'is-readonly': props.readonly }">
    <span class="vsa-affix__text" aria-hidden="true">{{ currencySymbol(money.currency) }}</span>
    <input
      :id="props.id"
      v-bind="$attrs"
      class="vsa-input vsa-num"
      type="text"
      inputmode="decimal"
      :value="text"
      :disabled="props.disabled"
      :readonly="props.readonly"
      :aria-required="props.required || undefined"
      :aria-invalid="props.invalid || undefined"
      :aria-describedby="props.describedby"
      autocomplete="off"
      @input="input"
      @blur="emit('blur')"
    />
  </div>
  <input
    v-else
    :id="props.id"
    v-bind="$attrs"
    class="vsa-input vsa-num"
    type="text"
    inputmode="numeric"
    :value="text"
    :disabled="props.disabled"
    :readonly="props.readonly"
    :aria-required="props.required || undefined"
    :aria-invalid="props.invalid || undefined"
    :aria-describedby="props.describedby"
    autocomplete="off"
    @input="input"
    @blur="emit('blur')"
  />
</template>
