import { createApp} from 'vue'

// 组件库、中文语言包、样式
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/theme-chalk/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'

import './asserts/custom.css'

import pinia from '$elpisStore'

import { createRouter, createWebHistory } from 'vue-router'


/**
 * 启动一个页面，每个 entry.xx.js 都调用它
 * @param pageComponent 页面组件
 * @param routes 前端路由，没有就不传
 * @param libs 要额外安装的 Vue 插件
 */
export default ( pageComponent, {routes, libs}={}) =>{
    const app = createApp(pageComponent)

    // 组件库
    app.use(ElementPlus, { locale: zhCn })

    // 状态管理
    app.use(pinia)

    // 额外的插件
    if(libs && libs.length){
        libs.forEach(lib => {
            app.use(lib)
        })
    }

    // 有路由就等路由准备好再显示
    if(routes && routes.length){
        const router= createRouter({
            history: createWebHistory(), // 地址里不带 #
            routes
            })
        app.use(router)
        router.isReady().then(()=>{
            app.mount('#root')
        })
    }else{
        app.mount('#root')
    }

}