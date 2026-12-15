<script setup lang="ts">
import { inject } from 'vue'
import { ADMIN_CONTEXT } from '../common/context'
import NoticeStack from '../widgets/feedback/notice-stack.vue'
import Dashboard from './dashboard.vue'
import SessionView from './views/session-view.vue'

/** 实例根：身份就绪后渲染外壳，之前渲染身份状态页。提示挂在实例内部。 */
const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] root 必须在 createAdminApp 创建的应用中使用')
const session = ctx.session
</script>

<template>
  <Dashboard v-if="session.state.status === 'ready'" />
  <SessionView v-else />
  <NoticeStack />
</template>
