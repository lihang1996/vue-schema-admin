<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'

/** 地址不对应任何菜单时显示，给出返回首页的出口。 */
const route = useRoute()
</script>

<template>
  <section class="vsa-missing" role="alert">
    <div class="vsa-missing__code vsa-num">404</div>
    <h1 class="vsa-missing__title">没有这个页面</h1>
    <p class="vsa-missing__text">地址 <span class="vsa-num">{{ route.fullPath }}</span> 不对应任何菜单。</p>
    <RouterLink to="/" class="vsa-btn vsa-btn--outline">回到首页</RouterLink>
  </section>
</template>

<style scoped>
.vsa-missing {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 48px 0;
}

.vsa-missing__code {
  font-size: 13px;
  color: var(--vsa-text-2);
}

.vsa-missing__title {
  margin: 0;
  font-size: 30px;
  font-weight: 700;
}

.vsa-missing__text {
  margin: 0 0 8px;
  color: var(--vsa-text-2);
}
</style>
