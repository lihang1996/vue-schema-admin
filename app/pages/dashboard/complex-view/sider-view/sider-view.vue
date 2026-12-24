<!-- 带侧边栏的页面，左边菜单写在 siderConfig.menu -->
<template>
   <sider-container v-if="menuList.length > 0">
      <template #menu-content>
         <el-menu 
         :default-active="activeKey" 
         :ellipsis="false"
         @select="onMenuSelect"
         >
            <template v-for="item in menuList">
               <sub-menu v-if="item.subMenu && item.subMenu.length > 0" :key="'sub-'+item.key" :menu-item="item"></sub-menu>
               <el-menu-item v-else :key="'item-'+item.key" :index="item.key">
                  {{ item.name }}
               </el-menu-item>
            </template>
         </el-menu>
      </template>
      <template #main-content>
         <router-view></router-view>
      </template>
   </sider-container>
   <!-- 没有侧边栏菜单，直接显示内容 -->
   <div v-else class="main-content-only">
      <router-view></router-view>
   </div>
</template>

<script setup>
import {ref,watch,onMounted} from 'vue';
import {useRouter,useRoute} from 'vue-router';
import {useMenuStore} from '$elpisStore/menu.js';
import SiderContainer from "$elpisWidgets/sider-container/sider-container.vue";
import SubMenu from "./complex-view/sub-menu/sub-menu.vue";

const router = useRouter();
const route = useRoute();
const menuStore = useMenuStore();
const menuList = ref([]);
const activeKey = ref('');
// 取当前菜单的侧边栏菜单
const setMenuList = () => {
   const menuItem = menuStore.findMenuItem({
      key:'key',
      value:route.query.key
   })
   if(menuItem && menuItem.siderConfig && menuItem.siderConfig.menu){
     menuList.value = menuItem.siderConfig.menu;
   } else {
     // 没有配置侧边栏，清空
     menuList.value = [];
   }
}
// 高亮当前菜单，没指定时打开第一个
const setActiveKey = () => {
   let siderMenuItem = menuStore.findMenuItem({
      key:'key',
      value:route.query.sider_key
   })

   if(!siderMenuItem){
      const hMenuItem = menuStore.findMenuItem({
         key:'key',
         value:route.query.key
      })
      if(hMenuItem && hMenuItem.siderConfig && hMenuItem.siderConfig.menu){
         const siderMenuList = hMenuItem.siderConfig.menu;
         siderMenuItem = menuStore.findFirstMenuItem(siderMenuList);
         if(siderMenuItem){
            // 自动进入第一个子菜单时替换当前记录，否则后退会停在没有内容的地址上
            handleMenuSelect(siderMenuItem.key, router.replace);
         }
      }
   }
   activeKey.value = siderMenuItem?.key;
}

watch([() => route.query.key,() => route.query.sider_key],() => {
   setActiveKey();
   setMenuList();
})
watch(() => menuStore.menuList,() => {
   setActiveKey();
   setMenuList();
},{ deep:true})


onMounted(() => {
   setActiveKey();
   setMenuList();
})


const onMenuSelect = (menuKey) => {
   
   handleMenuSelect(menuKey);
}

// 打开侧边栏里的页面
const handleMenuSelect = (menuKey, navigate = router.push) => {
   const menuItem = menuStore.findMenuItem({
      key:'key',
      value:menuKey
   })
   const { moduleType,key, customConfig } = menuItem;
   // 已经在这个页面了
   if(key === route.query.sider_key){
      return;
   }
   const pathMap = {
      iframe:'/iframe',
      schema:'/schema',
      custom: customConfig?.path
   }
   navigate({
      path:`/view/dashboard/sider${pathMap[moduleType]}`,
      query:{
         key:route.query.key,
         sider_key:key,
         proj_key:route.query.proj_key
      }
   })
}




</script>

<style lang="less" scoped>
.main-content-only {
  height: 100%;
  width: 100%;
  background: var(--app-bg-page);
}
</style>