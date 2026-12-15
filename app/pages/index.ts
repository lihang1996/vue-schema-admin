/**
 * ./pages 入口：浏览器侧。依赖 vue、vue-router、element-plus；不得引入任何 Node 或服务端模块。
 */
import { createApp, defineComponent, h, ref, type App, type VNode } from 'vue'
import { createRouter, createWebHistory, type Router, type RouteRecordRaw } from 'vue-router'
import { localeContextKey } from 'element-plus'
import en from 'element-plus/es/locale/lang/en'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import './assets/tokens.css'
import './assets/base.css'
import { formatDiagnostic } from '../../core/diagnostic'
import { collectProviders } from '../../core/entries'
import { prepareApp } from '../../core/prepare'
import type { Diagnostic } from '../../core/types'
import { ADMIN_CONTEXT, createId, type AdminContext } from './common/context'
import Dashboard from './dashboard/dashboard.vue'
import DiagnosticsView from './dashboard/views/diagnostics-view.vue'
import NotFoundView from './dashboard/views/not-found-view.vue'
import ResourceView from './dashboard/views/resource-view/resource-view.vue'
import type { DataProvider } from './provider'

export type { DataProvider, ListQuery, ListResult, ProviderContext } from './provider'

export interface AdminAppOptions {
  /** config/config.default.ts 的默认导出；不传时全部使用框架默认值。 */
  readonly config?: unknown
  /** import.meta.glob('/model/**\/*.ts', { eager: true }) 的结果。 */
  readonly models: Readonly<Record<string, unknown>>
  /** import.meta.glob('/app/api/*.ts', { eager: true }) 的结果；文件名即 provider 键。 */
  readonly providers: Readonly<Record<string, unknown>>
}

export interface AdminApp {
  readonly app: App
  /** 定义有错时为 null，此时挂载的是诊断页。 */
  readonly router: Router | null
  readonly diagnostics: readonly Diagnostic[]
  mount(target: string | Element): AdminApp
  unmount(): void
}

/**
 * 创建一个后台实例：校验配置与模型、生成菜单与路由、挂载默认外壳。
 * 定义有错时不抛出，而是挂载诊断页并在控制台打印同样的诊断，方便在浏览器里直接修正。
 *
 * @example
 * // app/main.ts
 * import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
 * import '@lh199.123/vue-schema-admin/style.css'
 * import config from '../config/config.default'
 *
 * createAdminApp({
 *   config,
 *   models: import.meta.glob('/model/**\/*.ts', { eager: true }),
 *   providers: import.meta.glob('/app/api/*.ts', { eager: true }),
 * }).mount('#app')
 */
export function createAdminApp(options: AdminAppOptions): AdminApp {
  const collected = collectProviders(options.providers)
  const prepared = prepareApp({
    config: options.config,
    models: options.models,
    providerKeys: [...collected.providers.keys()],
    diagnostics: collected.diagnostics,
  })
  const locale = prepared.config.locale.toLowerCase().startsWith('zh') ? zhCn : en

  const wrap = (child: () => VNode) =>
    defineComponent({
      name: 'VsaRoot',
      setup: () => () => h('div', { class: 'vsa-app' }, [child()]),
    })

  if (!prepared.ok) {
    const report = prepared.diagnostics.map(formatDiagnostic).join('\n\n')
    console.error(`[vsa] 后台没有启动，发现 ${prepared.diagnostics.length} 处定义错误：\n\n${report}`)
    const app = createApp(wrap(() => h(DiagnosticsView, { diagnostics: prepared.diagnostics, title: prepared.config.title })))
    app.provide(localeContextKey, ref(locale))
    return handle(app, null, prepared.diagnostics)
  }

  const { config, model } = prepared
  const context: AdminContext = {
    appId: createId('app'),
    config,
    model,
    // collectProviders 已确认每个值都带 list 方法。
    providers: collected.providers as ReadonlyMap<string, DataProvider>,
  }

  const first = model.resources[0]
  const routes: RouteRecordRaw[] = [
    { path: '/', redirect: config.homePath ?? first?.menu.path ?? '/404' },
    ...model.resources.map(
      (resource): RouteRecordRaw => ({
        path: resource.menu.path,
        name: `vsa:${resource.id}`,
        component: ResourceView,
        props: { resourceId: resource.id },
        meta: { title: resource.menu.label },
      }),
    ),
    { path: '/:pathMatch(.*)*', name: 'vsa:not-found', component: NotFoundView, meta: { title: '没有这个页面' } },
  ]
  const router = createRouter({ history: createWebHistory(config.base), routes })
  router.afterEach((to) => {
    if (typeof document === 'undefined') return
    const title = typeof to.meta['title'] === 'string' ? to.meta['title'] : ''
    document.title = title ? `${title} · ${config.title}` : config.title
  })

  const app = createApp(wrap(() => h(Dashboard)))
  app.provide(localeContextKey, ref(locale))
  app.provide(ADMIN_CONTEXT, context)
  app.use(router)
  return handle(app, router, [])
}

function handle(app: App, router: Router | null, diagnostics: readonly Diagnostic[]): AdminApp {
  let mounted = false
  const self: AdminApp = {
    app,
    router,
    diagnostics,
    mount(target) {
      const el = typeof target === 'string' ? document.querySelector(target) : target
      if (!el) throw new Error(`[vsa] 找不到挂载点 "${String(target)}"，请确认页面中存在该元素`)
      app.mount(el)
      mounted = true
      return self
    },
    unmount() {
      if (!mounted) return
      app.unmount()
      mounted = false
    },
  }
  return self
}
