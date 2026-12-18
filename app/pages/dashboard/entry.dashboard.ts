/**
 * 默认后台的路由与菜单：由编译后的模型生成，不手写。每个默认资源页还有一条详情路由。
 * 菜单按当前身份裁剪（看不到的资源不出现）；路由全部注册，无权直达时由页面显示拒绝原因而不是 404。
 */
import type { RouteLocationNormalized, RouteRecordRaw } from 'vue-router'
import { applyAccess, type Can } from '../../../core/access'
import type { AppConfig } from '../../../core/config'
import type { CompiledModel, CompiledResource } from '../../../core/types'
import DetailView from './views/detail-view.vue'
import NotFoundView from './views/not-found-view.vue'
import PageHost from './views/page-host.vue'
import ResourceView from './views/resource-view/resource-view.vue'

/** 每个资源一条路由：写了 page 的渲染自定义页面容器，其余渲染默认资源页。 */
export function dashboardRoutes(model: CompiledModel, config: AppConfig): RouteRecordRaw[] {
  const first = model.resources[0]
  return [
    { path: '/', redirect: config.homePath ?? first?.menu.path ?? '/404' },
    ...model.resources.flatMap((resource): RouteRecordRaw[] => [
      {
        path: resource.menu.path,
        name: `vsa:${resource.id}`,
        component: resource.page === null ? ResourceView : PageHost,
        props: { resourceId: resource.id },
        meta: { title: resource.menu.label, resourceId: resource.id },
      },
      // 默认资源页带详情页：<菜单路径>/<主键>。主键按不透明字符串处理（00123 与 123 是两条）。
      ...(resource.page === null
        ? [
            {
              path: `${resource.menu.path.replace(/\/$/, '')}/:recordId`,
              name: `vsa:${resource.id}:detail`,
              component: DetailView,
              props: (route: RouteLocationNormalized) => ({ resourceId: resource.id, recordId: String(route.params['recordId']) }),
              meta: { title: resource.menu.label, resourceId: resource.id },
            } satisfies RouteRecordRaw,
          ]
        : []),
    ]),
    { path: '/:pathMatch(.*)*', name: 'vsa:not-found', component: NotFoundView, meta: { title: '没有这个页面' } },
  ]
}

/** 当前身份可见的菜单项（模型已按 order、id 排好序）。 */
export function visibleMenu(model: CompiledModel, can: Can): CompiledResource[] {
  return model.resources.filter((resource) => applyAccess(resource, can).visible)
}
