<!-- 上下布局：上面页头，下面内容 -->
<template>
    <el-container class="header-container">
        <el-header class="header">
            <!-- 左边：图标和标题 -->
            <div class="title-panel">
                <img src="./assert/logo.png" class="logo" alt="">
                <span class="text">{{ title }}</span>
            </div>
            <!-- 中间：菜单 -->
            <div class="menu-panel">
                <slot name="menu-content"></slot>
            </div>
            <!-- 右边：设置和用户 -->
            <div class="setting-panel">
                <slot name="setting-content"></slot>
                <el-dropdown trigger="click" @command="handleUserCommand">
                    <button type="button" class="user">
                        <el-avatar :size="26" class="avatar">{{ userName.charAt(0).toUpperCase() }}</el-avatar>
                        <span>{{ userName }}</span>
                        <el-icon><ArrowDown /></el-icon>
                    </button>
                    <template #dropdown>
                        <el-dropdown-menu>
                            <el-dropdown-item command="logout">退出登录</el-dropdown-item>
                        </el-dropdown-menu>
                    </template>
                </el-dropdown>
            </div>
        </el-header>
        <el-main class="main-container">
            <!-- 页面内容 -->
            <slot name="main-content"></slot>
        </el-main>
    </el-container>
</template>
<script setup>
import { ref } from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
import { clearAuthToken } from '$elpisCommon/auth-token.js'

defineProps({
    title: String
})

// 用户名先写死，接入登录后换成真实的
const userName = ref('admin')

const handleUserCommand = (command) => {
    if (command !== 'logout') return
    clearAuthToken()
    window.location.href = '/' // 由服务端跳到 serverStart 配置的 homePage
}

</script>
<style lang="less" scoped>
.header-container {
  height: 100%;
  min-width: 1000px;
  overflow: hidden;
  background: var(--app-bg-page);

  .header {
    display: flex;
    align-items: center;
    height: var(--app-header-height);
    padding: 0 16px;
    background: var(--app-bg-elevated);
    border-bottom: 1px solid var(--app-border);
  }

  // 与侧边栏同宽，菜单和内容区左边对齐
  .title-panel {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    min-width: calc(var(--app-sider-width) - 16px);
    padding-right: 16px;
    box-sizing: border-box;

    .logo {
      margin-right: 10px;
      width: 26px;
      height: 26px;
      border-radius: 6px;
      object-fit: cover;
    }

    .text {
      font-size: 16px;
      font-weight: 600;
      white-space: nowrap;
      color: var(--el-text-color-primary);
    }
  }

  .menu-panel {
    flex: 1;
    min-width: 0;
  }

  .setting-panel {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 8px;

    .user {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 36px;
      padding: 0 8px;
      border: 0;
      border-radius: var(--app-radius-sm);
      background: none;
      font: inherit;
      color: var(--el-text-color-regular);
      cursor: pointer;

      &:hover {
        background: var(--app-bg-hover);
      }
    }

    .avatar {
      background: var(--app-accent-soft);
      color: var(--app-accent);
      font-size: 13px;
      font-weight: 600;
    }
  }

  .main-container {
    padding: 0;
    background: var(--app-bg-page);
  }
}
</style>
