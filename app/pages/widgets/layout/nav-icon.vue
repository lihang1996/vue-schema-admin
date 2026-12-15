<script setup lang="ts">
import type { MenuIcon } from '../../../../core/types'

/** 内置菜单图标，24 网格描边风格，与原型一致。装饰性图标，读屏文字由外层按钮提供。 */
const props = defineProps<{ name: MenuIcon }>()

const PATHS: Readonly<Record<MenuIcon, readonly string[]>> = {
  home: ['M3 12 12 4l9 8M5 10v10h14V10'],
  box: ['M21 8 12 3 3 8v8l9 5 9-5z', 'm3 8 9 5 9-5M12 13v8'],
  truck: ['M3 7h11v10H3zM14 10h4l3 3v4h-7', 'M5.5 18a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M15.5 18a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0'],
  users: ['M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19', 'M6.5 7.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0', 'M20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35M15 4.15a3.5 3.5 0 0 1 0 6.7'],
  chart: ['M4 20V10M10 20V4M16 20v-7M22 20H2'],
  list: ['M9 6h11M9 12h11M9 18h11', 'M4 6h.01M4 12h.01M4 18h.01'],
}
</script>

<template>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-for="d in PATHS[props.name]" :key="d" :d="d" />
  </svg>
</template>
