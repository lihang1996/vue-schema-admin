// 后台页面的入口：准备好路由，然后启动
import boot from '$elpisPages/boot.js'
import dashboard from './dashboard.vue'
import businessDashboardRouterConfig from '$businessDashboardRouterConfig'
 
const routes = []

// 顶部菜单打开的页面
routes.push({
    path:'/view/dashboard/iframe',
    component:()=>import('./complex-view/iframe-view/iframe-view.vue'),
})
routes.push({
    path:'/view/dashboard/schema',
    component:()=>import('./complex-view/schema-view/schema-view.vue'),
})

// 侧边栏里打开的页面
const siderRoutes =[
    {
        path:'iframe',
        component:()=>import('./complex-view/iframe-view/iframe-view.vue'),
    },
    {
        path:'schema',
        component:()=>import('./complex-view/schema-view/schema-view.vue'),
    }
]

// 带侧边栏的页面
routes.push({
    path:'/view/dashboard/sider',
    component:()=>import('./complex-view/sider-view/sider-view.vue'),
    children:siderRoutes
})
 // 业务项目自己加的页面
 if( typeof businessDashboardRouterConfig === 'function'){
    businessDashboardRouterConfig({routes, siderRoutes})
 }

// 侧边栏下没匹配到的地址
routes.push({
    path:'/view/dashboard/sider/:chapters+',
    component:()=>import('./complex-view/sider-view/sider-view.vue'),
})

boot(dashboard,{
    routes
})