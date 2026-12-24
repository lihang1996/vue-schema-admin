<!-- 后台页面的外壳：取项目配置，上面是菜单，下面是内容 -->
<template>
    <header-view :proj-name="projName" @menu-select="onMenuSelect">
        <template #main-content>
            <router-view></router-view>
        </template>
    </header-view>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute ,useRouter} from 'vue-router'
import HeaderView from './complex-view/header-view/header-view.vue'
import $curl from '$elpisCommon/curl.js'
import { useMenuStore } from '$elpisStore/menu'
import { useProjectStore } from '$elpisStore/project'

const route = useRoute()
const router = useRouter()
const menuStore = useMenuStore()
const projectStore = useProjectStore()

const projName = ref('')

onMounted(()=>{ 
    getProjectList()
    getProjectConfig()
})

// 取项目列表，给页头切换用
async function getProjectList(){
    const res = await $curl({
        method:'get',
        url:'/api/project/list',
        query:{
            proj_key: route.query.proj_key 
        }
    })
    if(!res || !res.success || !res.data){
        return
    }
    projectStore.setProjectList(res.data)
}

// 取当前项目的配置，里面有菜单
async function getProjectConfig(){
    const res = await $curl({
        method:'get',
        url:'/api/project',
        query:{
            proj_key:route.query.proj_key
        }
    })
    if(!res || !res.success || !res.data){
        return
    }
    const { name, menu } = res.data
    projName.value = name
    menuStore.setMenuList(menu)
}
// 点击菜单，跳到对应的页面
const onMenuSelect = (menuItem) => {
    const { moduleType, key, customConfig } = menuItem
    // 已经在这个页面了
    if(key === route.query.key){
        return
    }
   
    
    // 菜单类型对应的地址
    const pathMap = {
        iframe:'/iframe',
        schema:'/schema',
        sider:'/sider',
        custom:customConfig?.path
    }
    router.push({
        path:`/view/dashboard${pathMap[moduleType]}`,
        query:{
            key,
            proj_key:route.query.proj_key
        }
    })
}
</script>

<style lang="less" scoped>
:deep(.el-main) {
  padding: 0;
  background: var(--app-bg-page);
}
</style>