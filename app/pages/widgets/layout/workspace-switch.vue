<script setup lang="ts">
import { computed, inject } from 'vue'
import { ADMIN_CONTEXT } from '../../common/context'

/**
 * 工作区切换（technical-design §5.5）。用原生 select：键盘、读屏与手机都可用。
 * 切换被取消（例如有未保存更改）时选择框回到原工作区。
 */
const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] workspace-switch 必须在 createAdminApp 创建的应用中使用')
const session = ctx.session
const current = computed(() => session.state.switching?.target.id ?? session.state.workspace?.id ?? '')

function change(event: Event): void {
  const select = event.target as HTMLSelectElement
  const id = select.value
  void session.switchWorkspace(id).then((result) => {
    if (result === 'canceled') select.value = session.state.workspace?.id ?? ''
  })
}
</script>

<template>
  <label class="vsa-ws">
    <span class="vsa-visually-hidden">工作区</span>
    <select class="vsa-ws__select" :value="current" :disabled="session.state.switching?.phase === 'running'" @change="change">
      <option v-for="workspace in session.state.workspaces" :key="workspace.id" :value="workspace.id">{{ workspace.label }}</option>
    </select>
    <svg class="vsa-ws__chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
  </label>
</template>

<style scoped>
.vsa-ws {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.vsa-ws__select {
  appearance: none;
  min-height: 28px;
  padding: 0 24px 0 10px;
  border: 1px solid var(--vsa-border);
  border-radius: 14px;
  background: var(--vsa-surface);
  color: var(--vsa-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.vsa-ws__select:hover:not(:disabled) {
  border-color: var(--vsa-text-2);
}

.vsa-ws__select:disabled {
  color: var(--vsa-disabled);
  cursor: progress;
}

.vsa-ws__chevron {
  position: absolute;
  right: 9px;
  pointer-events: none;
  color: var(--vsa-text-2);
}

@media (max-width: 767px) {
  .vsa-ws__select {
    min-height: 44px;
  }
}
</style>
