<script setup lang="ts">
import { inject, onScopeDispose, shallowRef } from 'vue'
import { ADMIN_CONTEXT } from '../../common/context'
import type { Notice } from '../../common/notify'

/** 实例内的提示（ui-design §10：挂在实例根节点内，不动宿主 body）。过程提示用 status，错误用 alert。 */
const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] notice-stack 必须在 createAdminApp 创建的应用中使用')
const notifier = ctx.notifier
const notices = shallowRef<readonly Notice[]>(notifier.notices)
onScopeDispose(notifier.subscribe((next) => (notices.value = next)))
</script>

<template>
  <div class="vsa-notices" aria-live="polite">
    <div v-for="notice in notices" :key="notice.id" class="vsa-notice" :class="`vsa-notice--${notice.tone}`" :role="notice.tone === 'danger' ? 'alert' : 'status'">
      <span>{{ notice.text }}</span>
      <span v-if="notice.requestId" class="vsa-notice__id vsa-num">请求 {{ notice.requestId }}</span>
      <span v-if="notice.operation" class="vsa-notice__id vsa-num">操作 {{ notice.operation }}</span>
      <button type="button" class="vsa-notice__action" aria-label="关闭提示" @click="notifier.dismiss(notice.id)">×</button>
    </div>
  </div>
</template>

<style scoped>
.vsa-notices {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(420px, calc(100vw - 32px));
}

.vsa-notices .vsa-notice {
  box-shadow: var(--vsa-shadow-overlay);
}

@media (max-width: 767px) {
  .vsa-notices {
    right: 16px;
    /* 底部导航（72px）与列表页的新建悬浮按钮（56px）之上，不遮挡按钮。 */
    bottom: calc(160px + env(safe-area-inset-bottom));
  }
}
</style>
