<script setup lang="ts">
/**
 * 框架标识（docs/ui-design.md §6「标识」）。
 * tone="primary"：主色底块，用于深色背景与导航栏；tone="ink"：深色底块配主色首行，用于浅色背景。
 * size ≤ 20 时自动使用简化版。
 */
const props = withDefaults(defineProps<{ size?: number; tone?: 'primary' | 'ink'; label?: string }>(), {
  size: 36,
  tone: 'primary',
  label: 'Vue Schema Admin',
})
</script>

<template>
  <svg :width="props.size" :height="props.size" viewBox="0 0 40 40" role="img" :aria-label="props.label" class="vsa-brand-mark">
    <template v-if="props.size <= 20">
      <rect width="40" height="40" rx="10" fill="#22201C" />
      <rect x="8" y="9" width="24" height="5" rx="2.5" fill="#F07A45" />
      <rect x="8" y="17.5" width="16" height="5" rx="2.5" fill="#FFFFFF" />
      <rect x="8" y="26" width="20" height="5" rx="2.5" fill="#FFFFFF" />
    </template>
    <template v-else-if="props.tone === 'primary'">
      <rect width="40" height="40" rx="11" fill="var(--vsa-primary)" />
      <rect x="9" y="10" width="5" height="4" rx="2" fill="#FFFFFF" />
      <rect x="17" y="10" width="14" height="4" rx="2" fill="#22201C" />
      <rect x="9" y="18" width="5" height="4" rx="2" fill="#FFFFFF" fill-opacity=".6" />
      <rect x="17" y="18" width="9" height="4" rx="2" fill="#FFFFFF" />
      <rect x="9" y="26" width="5" height="4" rx="2" fill="#FFFFFF" fill-opacity=".6" />
      <rect x="17" y="26" width="12" height="4" rx="2" fill="#FFFFFF" />
    </template>
    <template v-else>
      <rect width="40" height="40" rx="11" fill="#22201C" />
      <rect x="9" y="10" width="5" height="4" rx="2" fill="#FFFFFF" />
      <rect x="17" y="10" width="14" height="4" rx="2" fill="#F07A45" />
      <rect x="9" y="18" width="5" height="4" rx="2" fill="#FFFFFF" fill-opacity=".55" />
      <rect x="17" y="18" width="9" height="4" rx="2" fill="#FFFFFF" />
      <rect x="9" y="26" width="5" height="4" rx="2" fill="#FFFFFF" fill-opacity=".55" />
      <rect x="17" y="26" width="12" height="4" rx="2" fill="#FFFFFF" />
    </template>
  </svg>
</template>

<style scoped>
.vsa-brand-mark {
  flex: none;
  display: block;
}
</style>
