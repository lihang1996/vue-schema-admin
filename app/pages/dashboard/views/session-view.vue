<script setup lang="ts">
import { computed, inject } from 'vue'
import { ADMIN_CONTEXT } from '../../common/context'
import BrandMark from '../../widgets/layout/brand-mark.vue'

/**
 * 身份未就绪时的整页状态：确认中、未登录、登录过期、读取失败。
 * 这些状态下不请求任何业务数据（technical-design §5.4「等待身份」）。
 */
const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] session-view 必须在 createAdminApp 创建的应用中使用')
const session = ctx.session
const status = computed(() => session.state.status)
const errorText = computed(() => (session.state.error instanceof Error ? session.state.error.message : '请检查网络后重试'))
</script>

<template>
  <section class="vsa-gate">
    <BrandMark :size="44" tone="ink" :label="ctx.config.title" />
    <div v-if="status === 'pending'" class="vsa-gate__body" role="status" aria-busy="true">
      <div class="vsa-gate__title">正在确认登录状态</div>
      <div class="vsa-gate__bar" aria-hidden="true" />
    </div>
    <div v-else-if="status === 'anonymous'" class="vsa-gate__body" role="alert">
      <div class="vsa-gate__title">请先登录</div>
      <p class="vsa-gate__text">登录后才能查看{{ ctx.config.title }}的数据。</p>
      <button type="button" class="vsa-btn vsa-btn--primary" @click="session.login()">去登录</button>
    </div>
    <div v-else-if="status === 'expired'" class="vsa-gate__body" role="alert">
      <div class="vsa-gate__title">登录已过期</div>
      <p class="vsa-gate__text">为保护数据，页面上的内容已清空。重新登录后回到这里继续。</p>
      <div class="vsa-gate__actions">
        <button type="button" class="vsa-btn vsa-btn--primary" @click="session.login()">重新登录</button>
        <button type="button" class="vsa-btn vsa-btn--outline" @click="session.reload()">我已登录，重新检查</button>
      </div>
    </div>
    <div v-else class="vsa-gate__body" role="alert">
      <div class="vsa-gate__title">没能读取登录状态</div>
      <p class="vsa-gate__text">{{ errorText }}</p>
      <button type="button" class="vsa-btn vsa-btn--outline" @click="session.reload()">重试</button>
    </div>
  </section>
</template>

<style scoped>
.vsa-gate {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: 32px 16px;
  text-align: center;
}

.vsa-gate__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 420px;
}

.vsa-gate__title {
  font-size: 20px;
  font-weight: 700;
}

.vsa-gate__text {
  margin: 0 0 8px;
  font-size: 14px;
  color: var(--vsa-text-2);
}

.vsa-gate__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.vsa-gate__bar {
  width: 160px;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--vsa-sunken) 0%, var(--vsa-border) 50%, var(--vsa-sunken) 100%);
  background-size: 200% 100%;
  animation: vsa-gate-shimmer 1.2s linear infinite;
}

@keyframes vsa-gate-shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .vsa-gate__bar {
    animation: none;
  }
}
</style>
