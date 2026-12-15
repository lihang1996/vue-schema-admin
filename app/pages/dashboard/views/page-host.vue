<script setup lang="ts">
import { computed, inject, provide } from 'vue'
import { RouterLink } from 'vue-router'
import { applyAccess } from '../../../../core/access'
import { ADMIN_CONTEXT } from '../../common/context'
import { PAGE_RESOURCE } from '../../common/use-admin-page'

/**
 * 自定义页面容器（模型里写了 page 的资源）：先按菜单能力判定可见，再渲染业务组件。
 * 默认列表、筛选、编辑抽屉都不加载，所以不会有默认页的查询与写入（C04）。
 */
const props = defineProps<{ resourceId: string }>()

const admin = inject(ADMIN_CONTEXT)
if (!admin) throw new Error('[vsa] 自定义页面必须在 createAdminApp 创建的应用中使用')
provide(PAGE_RESOURCE, props.resourceId)

const resource = computed(() => {
  const found = admin.model.resources.find((r) => r.id === props.resourceId)
  if (!found) throw new Error(`[vsa] 未知资源 "${props.resourceId}"`)
  return found
})
const access = computed(() => applyAccess(resource.value, admin.session.can))
const page = computed(() => {
  const key = resource.value.page
  return key === null ? null : (admin.pages.get(key) ?? null)
})
</script>

<template>
  <div v-if="!access.visible" class="vsa-state" role="alert">
    <div class="vsa-state__title">没有权限查看{{ resource.label }}</div>
    <p class="vsa-state__text">
      需要能力 <span class="vsa-num">{{ access.required }}</span>。请联系管理员开通，或切换到有权限的工作区。
    </p>
    <RouterLink to="/" class="vsa-btn vsa-btn--outline">回到首页</RouterLink>
  </div>
  <component :is="page" v-else-if="page" :key="`${resource.id}:${admin.session.partition().join('|')}`" :resource-id="resource.id" />
</template>
