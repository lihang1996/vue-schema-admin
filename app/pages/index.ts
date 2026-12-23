/**
 * ./pages 入口：浏览器侧。依赖 vue、vue-router、element-plus；不得引入任何 Node 或服务端模块。
 */
import { createApp, defineComponent, h, ref, type App, type Component, type VNode } from 'vue'
import { createRouter, createWebHistory, type Router } from 'vue-router'
import { localeContextKey } from 'element-plus'
import en from 'element-plus/es/locale/lang/en'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import './assets/tokens.css'
import './assets/base.css'
import { formatDiagnostic } from '../../core/diagnostic'
import { collectPages, collectProviders } from '../../core/entries'
import { prepareApp } from '../../core/prepare'
import type { Diagnostic } from '../../core/types'
import { claimElement, claimRouting, Disposer } from './boot'
import { assertSessionSource, type SessionSource } from './common/auth'
import { ADMIN_CONTEXT, createId, type AdminContext } from './common/context'
import { brandWarning } from './common/contrast'
import { createQueryParamHistory } from './common/history'
import { createNotifier } from './common/notify'
import { createQueryClient, type QueryClient } from './common/query'
import { createRequestClient, type RequestFn } from './common/request'
import Root from './dashboard/root.vue'
import DiagnosticsView from './dashboard/views/diagnostics-view.vue'
import { dashboardRoutes } from './dashboard/entry.dashboard'
import type { DataProvider } from './provider'
import { createSessionStore, type SessionStore } from './store/session'
import { checkWiring } from './common/wiring'
import { createControlRegistry } from './widgets/controls/registry'

export type { Condition, DataProvider, ListQuery, ListResult, ProviderContext, Receipt, RecordResult, SortSpec, UpdateContext, WriteContext } from './provider'
export type { ControlEmits, ControlProps } from './widgets/controls/contract'
export type { SessionInfo, SessionSource, WorkspaceInfo } from './common/auth'
export type { QueryClient, QueryKey, QueryState } from './common/query'
export { RequestError } from './common/request'
export { useAdminPage } from './common/use-admin-page'
export { usePanel } from './common/use-panel'
export { default as PanelFooter } from './widgets/overlay/panel-footer.vue'
export type { PanelContext } from './common/use-panel'
export type { AdminPage } from './common/use-admin-page'
export type { FieldError, RequestErrorKind, RequestFn, RequestOptions } from './common/request'
export type { SessionState, SessionStatus, SessionStore } from './store/session'
export type { UseQuery } from './common/use-query'
export { createQueryClient } from './common/query'
export { classifyError, createRequestClient } from './common/request'

export interface AdminAppOptions {
  /** config/config.default.ts 的默认导出；不传时全部使用框架默认值。 */
  readonly config?: unknown
  /** `import.meta.glob` 收集的 `/model` 目录下全部 `.ts` 文件（加 `{ eager: true }`）的结果。 */
  readonly models: Readonly<Record<string, unknown>>
  /** import.meta.glob('/app/api/*.ts', { eager: true }) 的结果；文件名即 provider 键。 */
  readonly providers: Readonly<Record<string, unknown>>
  /** 宿主的会话来源。不传时不做前端权限裁剪（数据范围仍由服务端决定）。 */
  readonly session?: SessionSource
  /** 宿主自己的请求客户端。传入后续期与登录过期提示由宿主负责，框架只做错误分类与展示。 */
  readonly request?: RequestFn
  /** 宿主共享的查询客户端（同页多个实例共用）。实例销毁只移除自己的缓存。 */
  readonly queryClient?: QueryClient
  /**
   * 同页放多个实例时，每个实例一个键：路由状态存进地址栏参数 vsa.<键>，前进后退互不干扰，
   * 并且只渲染内容区（不渲染导航栏）。不传时独占地址路径，渲染完整外壳。
   */
  readonly urlKey?: string
  /**
   * 自定义控件：键为 form.control 中写的控件键，值为 Vue 组件（契约见 ControlProps）。
   * 也可以用内置键（text、money、select…）替换内置控件。
   */
  readonly controls?: Readonly<Record<string, Component>>
  /**
   * 自定义页面：import.meta.glob('/app/pages/*.vue', { eager: true }) 的结果，文件名即模型中 page 的值。
   * 页面里用 useAdminPage() 拿到资源、数据提供器与身份。
   */
  readonly pages?: Readonly<Record<string, unknown>>
  /**
   * 动作面板与详情侧列：键为模型里 action.panel / aside 写的面板键，值为 Vue 组件。
   * 组件里用 usePanel() 拿到当前记录、provider 与写入上下文，用 PanelFooter 放底部按钮。
   */
  readonly panels?: Readonly<Record<string, Component>>
}

export interface AdminApp {
  readonly id: string
  readonly app: App
  /** 定义有错时为 null，此时挂载的是诊断页。 */
  readonly router: Router | null
  /** 定义有错时为 null。 */
  readonly session: SessionStore | null
  readonly diagnostics: readonly Diagnostic[]
  /** 挂载并开始读取身份；身份就绪前不请求任何业务数据。同一元素或同一实例重复挂载会抛错。 */
  mount(target: string | Element): AdminApp
  /** 取消在途请求、释放订阅与计时器、卸载界面。不关闭宿主路由，不清空宿主查询客户端里的其他缓存。可重复调用。 */
  dispose(): void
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
 *   models,        // import.meta.glob 收集的 /model 下的 .ts
 *   providers,     // import.meta.glob 收集的 /app/api 下的 .ts
 *   // 两者都加 { eager: true }
 *   session: { load: () => fetch('/api/session').then((r) => (r.ok ? r.json() : null)) },
 * }).mount('#app')
 */
export function createAdminApp(options: AdminAppOptions): AdminApp {
  if (options.session !== undefined) assertSessionSource(options.session)
  const appId = createId('app')
  const disposer = new Disposer()
  const collected = collectProviders(options.providers)
  const custom = collectPages(options.pages ?? {})
  const prepared = prepareApp({
    config: options.config,
    models: options.models,
    providerKeys: [...collected.providers.keys()],
    pageKeys: [...custom.pages.keys()],
    diagnostics: [...collected.diagnostics, ...custom.diagnostics],
  })
  const locale = prepared.config.locale.toLowerCase().startsWith('zh') ? zhCn : en
  const controls = createControlRegistry(options.controls ?? {})
  const panels = new Map<string, Component>(Object.entries(options.panels ?? {}))
  const wiring = prepared.ok ? checkWiring(prepared.model, controls, collected.providers as ReadonlyMap<string, DataProvider>, panels) : []
  const diagnostics = prepared.ok ? wiring : prepared.diagnostics
  const theme = prepared.config.theme

  const wrap = (child: () => VNode) =>
    defineComponent({
      name: 'VsaRoot',
      setup: () => () => h('div', { class: 'vsa-app', 'data-vsa-app': appId, ...(theme === 'auto' ? {} : { 'data-vsa-theme': theme }) }, [child()]),
    })

  if (!prepared.ok || diagnostics.length > 0) {
    const report = diagnostics.map(formatDiagnostic).join('\n\n')
    console.error(`[vsa] 后台没有启动，发现 ${diagnostics.length} 处定义错误：\n\n${report}`)
    const app = createApp(wrap(() => h(DiagnosticsView, { diagnostics, title: prepared.config.title })))
    app.provide(localeContextKey, ref(locale))
    return handle({ id: appId, app, router: null, session: null, diagnostics, disposer, start: () => undefined })
  }

  const { config, model } = prepared
  const urlKey = options.urlKey ?? null
  disposer.add(claimRouting(appId, urlKey))

  const ownQueries = options.queryClient === undefined
  const queries = options.queryClient ?? createQueryClient()
  // 共享客户端只移除本实例的缓存；自有客户端整体释放。
  disposer.add(() => (ownQueries ? queries.dispose() : queries.remove([appId])))

  const session = createSessionStore({ appId, source: options.session ?? null, queries })
  disposer.add(() => session.dispose())

  const hostRequest = options.request
  const notifier = createNotifier(hostRequest ? { hostOwned: ['unauthorized'] } : {})
  disposer.add(() => notifier.dispose())

  const source = options.session
  const request =
    hostRequest ??
    createRequestClient({
      baseURL: config.apiBase,
      timeout: config.requestTimeout,
      auth: {
        ...(source?.headers ? { headers: () => source.headers?.() ?? {} } : {}),
        ...(source?.refresh ? { refresh: () => source.refresh?.() ?? Promise.resolve(false) } : {}),
        onExpired: () => session.expire(),
      },
    })

  const context: AdminContext = {
    appId,
    config,
    model,
    // collectProviders 已确认每个值都带 list 方法。
    providers: collected.providers as ReadonlyMap<string, DataProvider>,
    session,
    queries,
    request,
    notifier,
    embedded: urlKey !== null,
    controls,
    // collectPages 已确认每个值都是默认导出；是否为合法组件由 Vue 渲染时检查。
    pages: custom.pages as ReadonlyMap<string, Component>,
    panels,
  }

  const routes = dashboardRoutes(model, config)
  const queryHistory = urlKey === null ? null : createQueryParamHistory(urlKey)
  const history = queryHistory ?? createWebHistory(config.base)
  const router = createRouter({ history, routes })
  queryHistory?.attach(router)
  disposer.add(() => history.destroy())
  if (urlKey === null) {
    router.afterEach((to) => {
      if (typeof document === 'undefined') return
      const title = typeof to.meta['title'] === 'string' ? to.meta['title'] : ''
      document.title = title ? `${title} · ${config.title}` : config.title
    })
  }

  const app = createApp(wrap(() => h(Root)))
  app.provide(localeContextKey, ref(locale))
  app.provide(ADMIN_CONTEXT, context)
  app.use(router)
  return handle({ id: appId, app, router, session, diagnostics: [], disposer, start: () => void session.start() })
}

function handle(input: {
  id: string
  app: App
  router: Router | null
  session: SessionStore | null
  diagnostics: readonly Diagnostic[]
  disposer: Disposer
  start: () => void
}): AdminApp {
  const { id, app, disposer } = input
  let mounted = false
  const self: AdminApp = {
    id,
    app,
    router: input.router,
    session: input.session,
    diagnostics: input.diagnostics,
    mount(target) {
      if (disposer.disposed) throw new Error(`[vsa] 实例 ${id} 已释放，不能再挂载`)
      if (mounted) throw new Error(`[vsa] 实例 ${id} 已经挂载，不能重复挂载`)
      const el = typeof target === 'string' ? document.querySelector(target) : target
      if (!el) throw new Error(`[vsa] 找不到挂载点 "${String(target)}"，请确认页面中存在该元素`)
      disposer.add(claimElement(el, id))
      app.mount(el)
      mounted = true
      disposer.add(() => {
        app.unmount()
        mounted = false
      })
      const root = el.querySelector('.vsa-app')
      const warning = root ? brandWarning(root) : null
      if (warning) console.warn(warning)
      input.start()
      return self
    },
    dispose() {
      disposer.run()
    },
  }
  return self
}
