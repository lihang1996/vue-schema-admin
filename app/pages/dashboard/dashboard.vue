<script setup lang="ts">
import { computed, inject, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { applyAccess } from '../../../core/access'
import { ADMIN_CONTEXT } from '../common/context'
import BrandMark from '../widgets/layout/brand-mark.vue'
import NavIcon from '../widgets/layout/nav-icon.vue'

/**
 * 默认外壳：左侧 64px 图标导航栏 + 内容区；窄屏时导航栏移到底部（ui-design.md §6、§9）。
 * 嵌入模式只渲染内容区（ui-design.md §10）。菜单按当前能力过滤；切换工作区的进度与失败在内容区顶部说明。
 */
const ctx = inject(ADMIN_CONTEXT)
if (!ctx) throw new Error('[vsa] dashboard 必须在 createAdminApp 创建的应用中使用')
const session = ctx.session
const route = useRoute()
const router = useRouter()

const resources = computed(() => ctx.model.resources.filter((resource) => applyAccess(resource, session.can).visible))
const switching = computed(() => session.state.switching)
const switchError = computed(() => {
  const error = switching.value?.error
  return error instanceof Error ? error.message : '请稍后重试'
})

// 切换完成后，当前页面在新工作区不可见时回到第一个可见菜单（深链接只在新工作区也允许时恢复）。
watch(
  () => session.state.workspace?.id,
  (next, previous) => {
    if (previous === undefined || next === previous) return
    const id = route.meta['resourceId']
    const current = ctx.model.resources.find((resource) => resource.id === id)
    if (!current || applyAccess(current, session.can).visible) return
    const fallback = resources.value[0]
    ctx.notifier.info(`「${current.menu.label}」在${session.state.workspace?.label ?? '当前工作区'}中不可用${fallback ? `，已回到「${fallback.menu.label}」` : ''}`, 'warning')
    void router.replace(fallback?.menu.path ?? '/')
  },
)
</script>

<template>
  <div class="vsa-shell" :class="{ 'is-embedded': ctx.embedded }">
    <nav v-if="!ctx.embedded" class="vsa-rail" aria-label="主导航">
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
      <div v-if="switching?.phase === 'running'" class="vsa-notice vsa-notice--info vsa-main__notice" role="status">
        正在切换到「{{ switching.target.label }}」…
      </div>
      <div v-else-if="switching?.phase === 'failed'" class="vsa-notice vsa-notice--danger vsa-main__notice" role="alert">
        没能切换到「{{ switching.target.label }}」：{{ switchError }}
        <button type="button" class="vsa-notice__action" @click="session.retrySwitch()">重试</button>
        <button v-if="switching.from" type="button" class="vsa-notice__action" @click="session.revertSwitch()">退回「{{ switching.from.label }}」</button>
      </div>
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

.vsa-shell.is-embedded {
  min-height: 0;
}

.is-embedded .vsa-main {
  padding: 0;
}

.vsa-main__notice {
  margin-bottom: 20px;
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
