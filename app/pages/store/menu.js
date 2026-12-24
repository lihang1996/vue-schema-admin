// 当前项目的菜单
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useMenuStore = defineStore('menu',()=> {
    // 菜单列表
    const menuList = ref([])
    // 保存菜单
    const setMenuList = (list) => {
        menuList.value = list
    }
    /**
     * 按某个字段找菜单，分组和侧边栏里的也会找
     * 例：findMenuItem({ key: 'key', value: 'order' })
     */
    const findMenuItem = ({key,value},mList=menuList.value) => {
        for(let i = 0; i < mList.length; ++i){
            const menuItem = mList[i]

            if(!menuItem){ continue }

            const { menuType, moduleType } = menuItem
            
            if(menuItem[key] === value){
                return menuItem
            }

            // 到分组里找
            if(menuType === 'group' && menuItem.subMenu){
                const mItem = findMenuItem({key,value},menuItem.subMenu)
                if(mItem){
                    return mItem
                }
            }

            // 到侧边栏里找
            if(moduleType === 'sider' && menuItem.siderConfig && menuItem.siderConfig.menu){
                const mItem = findMenuItem({key,value},menuItem.siderConfig.menu)
                if(mItem){
                    return mItem
                }
            }
        }
        return null
    }
    // 找出第一个能打开的菜单
    const findFirstMenuItem = function (mList = menuList.value) {
        if (!mList || !mList[0]) return;
        let firstMenuItem = mList[0];
        if (firstMenuItem.subMenu) {
          firstMenuItem = findFirstMenuItem(firstMenuItem.subMenu);
        }
        return firstMenuItem;
      };
    
    return {
        menuList,
        setMenuList,
        findFirstMenuItem,
        findMenuItem
    }
}) 
