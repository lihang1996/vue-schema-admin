<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { setField } from '../../../../core/form'
import { formatCell } from '../../../../core/format'
import type { RuleError } from '../../../../core/rules'
import type { FormPlan, FormPlanItem } from '../../../../core/types'
import { ADMIN_CONTEXT } from '../../common/context'
import { formSections, type ConflictHint, type OptionState } from './sections'

/**
 * 表单：按场景计划生成字段，按 form.group 分区块。只维护草稿，不保存：
 * 联动清空、校验结果展示、错误定位由这里负责；提交、冲突与刷新由 resource-view 负责。
 */
const props = withDefaults(
  defineProps<{
    plan: FormPlan
    draft: Readonly<Record<string, unknown>>
    errors?: Readonly<Record<string, RuleError>>
    /** 远程候选的状态，键为字段 id。 */
    choices?: Readonly<Record<string, OptionState>>
    /** 版本冲突：字段 id → 原值与服务端最新值的显示文本。 */
    conflicts?: Readonly<Record<string, ConflictHint>>
    /** 提交中：全部控件禁用。 */
    locked?: boolean
    idPrefix: string
  }>(),
  { errors: () => ({}), choices: () => ({}), conflicts: () => ({}), locked: false },
)
const emit = defineEmits<{
  'update:draft': [draft: Record<string, unknown>]
  /** 依赖字段改变后被清空的字段，父组件据此重新加载候选。 */
  cleared: [ids: string[]]
  'retry-options': [id: string]
}>()

const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] schema-form 必须在 createAdminApp 创建的应用中使用')
const admin = ctx
const root = ref<HTMLElement | null>(null)

const sections = computed(() => formSections(props.plan, props.errors, props.idPrefix))
const fieldId = (item: FormPlanItem) => `${props.idPrefix}-${item.id}`

function control(item: FormPlanItem) {
  const found = admin.controls.resolve(item.control)
  if (!found) throw new Error(`[vsa] 字段 "${item.id}" 的控件 "${item.control}" 没有注册`)
  return found
}

function describedby(item: FormPlanItem): string | undefined {
  const ids = [item.help ? `${fieldId(item)}-help` : null, item.lock ? `${fieldId(item)}-lock` : null, props.errors[item.id] ? `${fieldId(item)}-error` : null, props.conflicts[item.id] ? `${fieldId(item)}-conflict` : null].filter(Boolean)
  return ids.length > 0 ? ids.join(' ') : undefined
}

// 同一帧内连续改多个字段时，props 还没随父组件更新；以最近一次发出的草稿为准，避免丢失前一次修改。
let latest: Readonly<Record<string, unknown>> = props.draft
watch(
  () => props.draft,
  (draft) => (latest = draft),
)

function update(item: FormPlanItem, value: unknown): void {
  const { draft, cleared } = setField(props.plan, latest, item.id, value)
  latest = draft
  emit('update:draft', draft)
  if (cleared.length > 0) emit('cleared', cleared)
}

function readonlyText(item: FormPlanItem) {
  return formatCell(item.field, props.draft[item.id], { locale: admin.config.locale, timeZone: admin.config.timeZone })
}

/** 定位到首个错误字段并聚焦（ui-design §8 第 4 条）。 */
async function focusFirstError(): Promise<void> {
  await nextTick()
  const first = props.plan.fields.find((item) => props.errors[item.id])
  if (!first || !root.value) return
  const el = root.value.querySelector<HTMLElement>(`#${CSS.escape(fieldId(first))}`)
  el?.scrollIntoView?.({ block: 'center' })
  ;(el?.matches('input, select, textarea, button') ? el : el?.querySelector<HTMLElement>('input, select, textarea, button'))?.focus()
}

function focusSection(id: string): void {
  const section = root.value?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
  section?.scrollIntoView?.({ block: 'start' })
  section?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus()
}

defineExpose({ focusFirstError, focusSection, sections })
</script>

<template>
  <div ref="root" class="vsa-form">
    <section v-for="section in sections" :id="section.id" :key="section.id" class="vsa-form__section" :aria-labelledby="sections.length > 1 ? `${section.id}-title` : undefined">
      <h3 v-if="sections.length > 1" :id="`${section.id}-title`" class="vsa-form__section-title">{{ section.label }}</h3>
      <div class="vsa-form__grid">
        <div
          v-for="item in section.items"
          :key="item.id"
          class="vsa-field"
          :class="{ 'is-readonly': item.mode === 'readonly' }"
          :style="{ gridColumn: `span ${item.span / 2}` }"
          :data-field="item.id"
        >
          <label :id="`${fieldId(item)}-label`" class="vsa-field__label" :for="item.mode === 'editable' ? fieldId(item) : undefined">
            {{ item.label }}
            <span v-if="item.required" class="vsa-field__required" aria-hidden="true">*</span>
            <span v-if="item.required" class="vsa-visually-hidden">（必填）</span>
          </label>

          <template v-if="item.mode === 'readonly'">
            <div :id="fieldId(item)" class="vsa-form__readonly" :class="{ 'is-empty': readonlyText(item).empty }" :aria-describedby="describedby(item)">
              {{ readonlyText(item).text }}
            </div>
            <span :id="`${fieldId(item)}-lock`" class="vsa-field__lock">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              {{ item.lock ? `只读：需要能力 ${item.lock}` : '只读' }}
            </span>
          </template>

          <component
            :is="control(item)"
            v-else
            :id="fieldId(item)"
            :field="item.field"
            :value="props.draft[item.id]"
            mode="form"
            :disabled="props.locked"
            :required="item.required"
            :invalid="Boolean(props.errors[item.id])"
            :describedby="describedby(item)"
            :options="props.choices[item.id]?.options ?? null"
            :busy="props.choices[item.id]?.busy ?? false"
            :load-error="props.choices[item.id]?.error ?? null"
            :locale="admin.config.locale"
            :time-zone="admin.config.timeZone"
            :workspace="admin.session.state.workspace?.id ?? null"
            @update:value="update(item, $event)"
            @retry="emit('retry-options', item.id)"
          />

          <span v-if="item.help" :id="`${fieldId(item)}-help`" class="vsa-field__help">{{ item.help }}</span>
          <span v-if="props.conflicts[item.id]" :id="`${fieldId(item)}-conflict`" class="vsa-form__conflict">
            原值 <span class="vsa-num">{{ props.conflicts[item.id]?.original }}</span> → 服务端最新值
            <strong class="vsa-num">{{ props.conflicts[item.id]?.latest }}</strong>
          </span>
          <span v-if="props.errors[item.id]" :id="`${fieldId(item)}-error`" class="vsa-field__error">{{ props.errors[item.id]?.message }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.vsa-form {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.vsa-form__section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 12px;
}

.vsa-form__section-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

/* 定义里的 span 是 24 等分（6/8/12/24），这里用 12 列渲染：24 列时 23 道列间距就有 460px，窄抽屉放不下。 */
.vsa-form__grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 16px 20px;
}

.vsa-form__readonly {
  display: flex;
  align-items: center;
  min-height: 42px;
  padding: 0 14px;
  border-radius: var(--vsa-radius-input);
  background: var(--vsa-bg);
  font-size: 15px;
  overflow-wrap: anywhere;
}

.vsa-form__readonly.is-empty {
  color: var(--vsa-text-2);
}

.vsa-form__conflict {
  font-size: 13px;
  color: var(--vsa-warning);
}

@media (max-width: 767px) {
  .vsa-form__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .vsa-form__grid > .vsa-field {
    grid-column: 1 / -1 !important;
  }
}
</style>
