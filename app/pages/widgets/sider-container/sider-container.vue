<!-- 左右布局：左边菜单，右边内容 -->
<template>
    <el-container class="sider-container">
        <el-aside class="aside">
            <slot name="menu-content"></slot>
        </el-aside>
        <el-main>
            <slot name="main-content"></slot>
        </el-main>
    </el-container>

</template>
<script setup>

</script>
<style lang="less" scoped>
.sider-container {
  height: 100%;
  background: var(--app-bg-page);

  .aside {
    width: var(--app-sider-width);
    background: var(--app-bg-elevated);
    border-right: 1px solid var(--app-border);
    overflow-y: auto;
    overflow-x: hidden;
  }

  .el-main {
    overflow: auto;
    padding: 0;
  }
}

:deep(.el-menu) {
  --el-menu-item-height: 40px;
  --el-menu-sub-item-height: 40px;
  padding: 8px;
  border-right: 0;

  .el-menu {
    padding: 0;
  }

  .el-menu-item,
  .el-sub-menu__title {
    margin-bottom: 2px;
    border-radius: var(--app-radius-sm);
  }

  .el-menu-item.is-active {
    background: var(--app-accent-soft);
    font-weight: 500;
  }
}
</style>
