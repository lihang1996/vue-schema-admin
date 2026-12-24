<!-- 顶部的多级菜单 -->
<template>
  <el-sub-menu :index="menuItem.key">
    <template #title>
      <span>{{ menuItem.name }}</span>
    </template>
    <template v-for="item in menuItem.subMenu">
      <sub-menu v-if="item.subMenu && item.subMenu.length > 0" :key="`submenu-${item.key}`" :menu-item="item" />
      <el-menu-item v-else :key="`item-${item.key}`" :index="item.key">
        {{ item.name }}
      </el-menu-item>
    </template>
  </el-sub-menu>
</template>

<script setup>
// 多级菜单时引用自己
defineOptions({ name: 'SubMenu' })
const { menuItem } = defineProps(['menuItem'])
</script>
