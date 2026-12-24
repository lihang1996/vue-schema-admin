<!-- 页头：左边菜单，右边切换项目 -->
<template>
    <header-container :title="systemName || projName">
        <template #menu-content>
            <!-- 菜单 -->
             <el-menu :default-active="activeKey" mode="horizontal" @select="onMenuSelect" :ellipsis="false">
                <template v-for="item in menuStore.menuList">
                    <sub-menu v-if="item.subMenu && item.subMenu.length > 0" :key="`submenu-${item.key}`" :menu-item="item" />
                    <el-menu-item v-else :key="`item-${item.key}`" :index="item.key">
                        {{ item.name }}
                    </el-menu-item>
                </template>
             </el-menu>
        </template>
        <template #setting-content>
            <!-- 切换项目，只有一个项目时不能点 -->
             <el-dropdown trigger="click" @command="handleProjectCommand">
                <button type="button" class="project-list">
                    {{ projName }}
                    <el-icon v-if="projectStore.projectList.length > 1" class="el-icon--right">
                        <ArrowDown />
                    </el-icon>
                </button>
                <template v-if="projectStore.projectList.length > 1" #dropdown>
                    <el-dropdown-menu>
                        <el-dropdown-item v-for="item in projectStore.projectList" :key="item.key" :command="item.key" :disabled="item.name === projName">
                            {{ item.name }}
                        </el-dropdown-item>
                    </el-dropdown-menu>
                </template>
             </el-dropdown>
        </template>  
        <template #main-content>
            <slot name="main-content"></slot>
        </template>

    </header-container>
  
</template>

<script setup>
import { ref ,watch, onMounted} from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown } from '@element-plus/icons-vue'
 import HeaderContainer from "$elpisWidgets/header-container/header-container.vue";
 import SubMenu from "./complex-view/sub-menu/sub-menu.vue";
 import { useMenuStore } from '$elpisStore/menu'
import { useProjectStore } from '$elpisStore/project'

const route = useRoute()

const menuStore = useMenuStore()
const projectStore = useProjectStore()

 defineProps({
    projName: String
 })
 const emit = defineEmits(['menu-select'])
// 当前高亮的菜单
const activeKey = ref('')
// 左上角显示系统名（serverStart 的 name），当前项目名在右侧切换
const systemName = window.options?.name

watch(()=>route.query.key,()=>{
    setActiveKey()
})
watch(()=>menuStore.menuList,()=>{
    setActiveKey()
},{ deep:true})

onMounted(()=>{
    setActiveKey()
})
// 按地址栏的 key 高亮菜单
const setActiveKey = () => {
    const menuItem = menuStore.findMenuItem({
        key:'key',
        value:route.query.key || ''
    })
    activeKey.value = menuItem?.key || ''
}
 // 点了菜单，交给外层跳转
 const onMenuSelect = (menuKey) => {
    const menuItem = menuStore.findMenuItem({
        key:'key',
        value:menuKey
    })
   emit('menu-select',menuItem)
 }

 // 切换项目，打开它的首页
 const handleProjectCommand = (event) => {
    const projectItem = projectStore.projectList.find(item => item.key === event)
    if(!projectItem?.homePage){
        return
    }
    window.location.replace(`/view/dashboard${projectItem.homePage}`)
 }
</script>
<style lang="less" scoped>
.project-list {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--app-border-strong);
  border-radius: var(--app-radius-sm);
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--el-text-color-regular);
  cursor: pointer;

  &:hover {
    border-color: var(--app-accent);
    color: var(--app-accent);
  }
}

:deep(.el-menu--horizontal.el-menu) {
  --el-menu-horizontal-height: calc(var(--app-header-height) - 1px);
  --el-menu-hover-bg-color: transparent;
  --el-menu-hover-text-color: var(--app-accent);
  border-bottom: 0;

  > .el-menu-item,
  > .el-sub-menu .el-sub-menu__title {
    padding: 0 16px;
  }

  .el-sub-menu__icon-arrow {
    position: static;
    margin: 0 0 0 4px;
  }

  > .el-menu-item.is-active,
  > .el-sub-menu.is-active .el-sub-menu__title {
    font-weight: 500;
  }
}
</style>
