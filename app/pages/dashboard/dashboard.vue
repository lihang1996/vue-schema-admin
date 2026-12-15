<script setup lang="ts">
import { inject } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { ADMIN_CONTEXT } from '../common/context'
import BrandMark from '../widgets/layout/brand-mark.vue'
import NavIcon from '../widgets/layout/nav-icon.vue'

/** 默认外壳：左侧 64px 图标导航栏 + 内容区；窄屏时导航栏移到底部（ui-design.md §6、§9）。 */
const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] dashboard 必须在 createAdminApp 创建的应用中使用')
const resources = ctx.model.resources
</script>

<template>
  <div class="vsa-shell">
    <nav class="vsa-rail" aria-label="主导航">
      <BrandMark class="vsa-rail__brand" :size="36" :label="ctx.config.title" />
      <RouterLink
        v-for="resource in resources"
        :key="resource.id"
        v-slot="{ href, navigate, isActive }"
        :to="resource.menu.path"
        custom
      >
        <a
          :href="href"
          class="vsa-rail__item"
          :class="{ 'is-active': isActive }"
          :aria-label="resource.menu.label"
          :aria-current="isActive ? 'page' : undefined"
          :title="resource.menu.label"
          @click="navigate"
        >
          <NavIcon :name="resource.menu.icon" />
          <span class="vsa-rail__text">{{ resource.menu.label }}</span>
        </a>
      </RouterLink>
    </nav>
    <main class="vsa-main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.vsa-shell {
  display: flex;
  min-height: 100vh;
}

.vsa-rail {
  position: sticky;
  top: 0;
  flex: 0 0 var(--vsa-rail-width);
  height: 100vh;
  background: var(--vsa-rail);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 16px 0;
  z-index: 10;
}

.vsa-rail__brand {
  margin-bottom: 14px;
}

.vsa-rail__item {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--vsa-rail-text);
  text-decoration: none;
  transition: background-color 0.15s, color 0.15s;
}

.vsa-rail__item:hover {
  color: #ffffff;
  background: color-mix(in srgb, var(--vsa-rail-active) 60%, transparent);
}

.vsa-rail__item.is-active {
  background: var(--vsa-rail-active);
  color: #ffffff;
}

.vsa-rail__item:focus-visible {
  outline-color: var(--vsa-primary);
  outline-offset: 2px;
}

.vsa-rail__text {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.vsa-main {
  flex: 1 1 auto;
  min-width: 0;
  padding: 32px 40px;
}

@media (max-width: 767px) {
  .vsa-shell {
    flex-direction: column;
  }

  .vsa-rail {
    position: fixed;
    inset: auto 0 0 0;
    height: 72px;
    flex-direction: row;
    justify-content: space-around;
    padding: 0 12px env(safe-area-inset-bottom);
  }

  .vsa-rail__brand {
    display: none;
  }

  .vsa-rail__item {
    width: auto;
    min-width: 64px;
    height: 56px;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
  }

  .vsa-rail__text {
    position: static;
    width: auto;
    height: auto;
    clip: auto;
  }

  .vsa-main {
    padding: 20px 16px 96px;
  }
}
</style>
