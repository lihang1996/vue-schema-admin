<script setup lang="ts">
import OverlayPanel from '../overlay/overlay-panel.vue'
import type { Confirm } from './use-confirm'

/** 确认框：危险操作默认聚焦「取消」，避免回车误删。 */
const props = defineProps<{ confirm: Confirm }>()
</script>

<template>
  <OverlayPanel
    :open="props.confirm.pending.value !== null"
    kind="dialog"
    :title="props.confirm.pending.value?.title ?? ''"
    :initial-focus="props.confirm.pending.value?.danger ? '[data-cancel]' : '[data-confirm]'"
    @close="props.confirm.answer(false)"
  >
    <p class="vsa-confirm__text">{{ props.confirm.pending.value?.message }}</p>
    <template #footer>
      <button type="button" class="vsa-btn vsa-btn--quiet" data-cancel @click="props.confirm.answer(false)">{{ props.confirm.pending.value?.cancelLabel ?? '取消' }}</button>
      <button
        type="button"
        class="vsa-btn"
        :class="props.confirm.pending.value?.danger ? 'vsa-btn--danger' : 'vsa-btn--primary'"
        data-confirm
        @click="props.confirm.answer(true)"
      >
        {{ props.confirm.pending.value?.confirmLabel }}
      </button>
    </template>
  </OverlayPanel>
</template>

<style scoped>
.vsa-confirm__text {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vsa-text-2);
}
</style>
