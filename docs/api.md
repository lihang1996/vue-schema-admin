# 公开 API 速查

[返回 README](../README.md) · [快速开始](getting-started.md) · [技术设计](technical-design.md)

框架只有一个包、三个代码入口和一份样式。下表列出每个入口的全部导出，与当前版本的类型声明一一对应。

| 入口 | 导入方式 | 需要 |
| --- | --- | --- |
| 根入口 | `@lh199.123/vue-schema-admin` | 无依赖，浏览器、Node 与测试都可以运行 |
| 页面入口 | `@lh199.123/vue-schema-admin/pages` | `vue`、`vue-router`、`element-plus` |
| 服务端入口 | `@lh199.123/vue-schema-admin/server` | Node；Fastify 由宿主传入 |
| 样式 | `@lh199.123/vue-schema-admin/style.css` | 在页面入口的宿主里引入一次 |

服务端和根入口的声明支持 TypeScript NodeNext 与 Bundler。宿主离开嵌入页面前调用 `await app.session?.confirmLeave()`，返回 false 时取消导航。[宿主示例](embed.md)

框架的 `usePanel().record` 会过滤模型中当前身份无权读取的字段。扩展自行调用接口时仍要遵守字段权限，服务端必须独立裁剪。

## 根入口 `@lh199.123/vue-schema-admin`

| 导出 | 说明 |
| --- | --- |
| `defineResource(def)` | 声明资源，只做类型收窄与浅冻结 |
| `defineView(def)` | 声明视图 |
| `defineProject(def)` | 声明项目覆盖 |
| `defineConfig(config)` | 声明应用配置 |
| `compileModel(entries, providerKeys, options?)` | 校验并编译模型，返回 `{ ok: true, model }` 或 `{ ok: false, diagnostics }` |
| `formatDiagnostic(d)` | 把一条诊断格式化为多行文本 |
| `validateForm(plan, values)` | 校验表单计划中所有可编辑字段，返回按字段 ID 索引的错误，兼容旧版调用 |
| `checkValue(field, value, { required, choices? })` | 按字段规则校验一个值，返回第一条错误或 `null` |
| `formatMinorUnits(value, currency, scale)` | 最小单位整数格式化为金额文本：`4990` → `¥49.90` |
| `parseMinorUnits(text, scale)` | 金额文本转最小单位整数，超精度时报错而不截断 |
| 类型 | `ResourceDef`、`FieldDef`、`ViewDef`、`ProjectDef`、`ActionDef`、`MenuDef`、`AppConfig`、`UserConfig`、`CompiledModel`、`CompiledResource`、`CompiledView`、`ScenePlan`、`Diagnostic`、`DiagnosticCode`、`ModelEntry`、`RuleError`、`RuleCode`、各字段类型与投影类型 |

`compileModel` 的 `entries` 是 `{ file, value }` 数组，`file` 按约定书写；`providerKeys` 是可用的数据提供器键；`options.project` 选用项目覆盖，`options.pageKeys` 是可用的自定义页面键。

配置键（`AppConfig`）：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `title` | `'管理后台'` | 外壳左上角与页面标题 |
| `base` | `'/'` | 部署路径，以 `/` 开头并以 `/` 结尾 |
| `homePath` | `null` | 打开根路径时跳转的页面，`null` 表示第一个菜单 |
| `pageSize` | `20` | 列表默认每页条数，可选 `20`、`50`、`100` |
| `locale` | `'zh-CN'` | 数字、金额与时间的格式化语言 |
| `timeZone` | `'Asia/Shanghai'` | 业务时区，日期筛选与时间显示按它换算 |
| `project` | `null` | 选用的项目覆盖 |
| `apiBase` | `''` | 请求客户端的基址，`request({ url: 'suppliers' })` 相对它拼接 |
| `requestTimeout` | `15000` | 请求超时（毫秒） |
| `theme` | `'auto'` | `auto`、`light` 或 `dark` |

未知键与非法值在启动时直接报错，不静默忽略。

## 页面入口 `@lh199.123/vue-schema-admin/pages`

| 导出 | 说明 |
| --- | --- |
| `createAdminApp(options)` | 创建后台实例，返回 `{ id, app, router, session, diagnostics, mount(target), dispose() }` |
| `useAdminPage<T>()` | 在自定义页面里取得资源、数据提供器、身份与查询能力 |
| `usePanel<T>()` | 在动作面板与详情侧列里取得当前记录、写入上下文与查询能力 |
| `PanelFooter` | 面板的底部按钮区组件 |
| `RequestError` | 分类后的请求错误：`kind`、`status`、`requestId`、`operation`、`retryable`、`retryAfterMs`、`fields`、`detail` |
| `classifyError(error)` | 把任意错误归入分类，宿主客户端抛出的错误按 `status` 推断；取消返回 `'canceled'` |
| `createRequestClient(options)` | 单独创建请求客户端：`{ baseURL, timeout, auth?, fetch? }` |
| `createQueryClient()` | 单独创建查询客户端，用于同页多个实例共享 |
| 类型 | `AdminAppOptions`、`AdminApp`、`AdminPage`、`PanelContext`、`ControlProps`、`ControlEmits`、`SessionSource`、`SessionInfo`、`WorkspaceInfo`、`DataProvider`、`ListQuery`、`ListResult`、`ProviderContext`、`WriteContext`、`UpdateContext`、`RecordResult`、`Receipt`、`Condition`、`SortSpec`、`RequestFn`、`RequestOptions`、`RequestErrorKind`、`FieldError`、`QueryClient`、`QueryKey`、`QueryState`、`UseQuery`、`SessionStore`、`SessionState`、`SessionStatus` |

`createAdminApp` 的选项：

| 选项 | 必要性 | 说明 |
| --- | --- | --- |
| `config` | 可选 | `config/config.default.ts` 的默认导出，不传时全部使用默认值 |
| `models` | 必须 | `import.meta.glob('/model/**/*.ts', { eager: true })` 的结果，或键按约定书写的手写对象 |
| `providers` | 必须 | `import.meta.glob('/app/api/*.ts', { eager: true })` 的结果，或手写对象 |
| `session` | 可选 | 会话来源 `{ load, headers?, refresh?, switchWorkspace?, login? }` |
| `request` | 可选 | 宿主自己的请求客户端，类型 `<T>(options: RequestOptions) => Promise<T>` |
| `queryClient` | 可选 | 同页多个实例共享的查询客户端 |
| `urlKey` | 可选 | 嵌入模式：只渲染内容区，路由状态存进地址栏参数 `vsa.<键>`，同页每个实例的键必须不同 |
| `controls` | 可选 | 自定义控件：控件键 → Vue 组件，也可以用内置键替换内置控件 |
| `pages` | 可选 | `import.meta.glob('/app/pages/*.vue', { eager: true })` 的结果 |
| `panels` | 可选 | 动作面板与详情侧列：面板键 → Vue 组件 |

实例方法：`mount(target)` 挂载并开始读取身份，身份就绪前不请求业务数据；同一元素或同一实例重复挂载会抛错。`dispose()` 取消在途请求、释放订阅与计时器、卸载界面，可重复调用，不关闭宿主路由，也不清空宿主查询客户端里的其他缓存。

`RequestOptions`：`url`、`method`、`query`、`body`、`headers`、`signal`、`operation`、`timeout`，见[数据提供器](data-provider.md#请求客户端)。

## 服务端入口 `@lh199.123/vue-schema-admin/server`

| 导出 | 说明 |
| --- | --- |
| `createAdminServer(options)` | 装配业务目录，返回 `{ app, fastify, routes, listen(), close() }` |
| `ServerLoadError` | 装配失败时抛出，`diagnostics` 给出每个问题的文件、路径与修复建议 |
| `Controller` | 控制器基类，提供 `this.app`、`this.config`、`this.service` |
| `Service` | 服务基类，提供 `this.app`、`this.config`、`this.service` |
| `HttpError(status, code, message, { fields?, latest? }?)` | 可预期的失败，转成统一错误体 |
| `defineMiddleware(fn)`、`defineExtend(fn)`、`defineRoutes(routes)`、`defineRouteSchema(schema)` | 类型助手 |
| `loadModel({ root, importModule?, allProjects? })` | 读取并编译业务项目的配置与模型 |
| `formatDiagnostic(d)` | 同根入口 |
| 类型 | `AdminServerOptions`、`AdminServer`、`ServerApp`、`ServiceMap`、`RequestContext`、`Middleware`、`Extend`、`RouteDef`、`RouteSchema`、`Routes`、`ServerConfig`、`ServerSettings`、`FastifyFactory`、`FastifyOptions`、`ModuleImporter`、`FieldIssue`、`LoadModelOptions`、`PrepareResult` |

`createAdminServer` 的选项：`root`（业务项目根目录，默认当前目录）、`fastify`（宿主的 Fastify 工厂，必填）、`env`（环境名）、`config`（优先级最高的显式参数）、`importModule`（替换默认的 Node 原生加载）。

## 样式 `@lh199.123/vue-schema-admin/style.css`

设计变量与组件样式，只作用于实例根节点 `.vsa-app`。在页面入口所在的宿主里引入一次；`vsa` 生成的页面由业务入口自己引入。可用的样式类与变量见[自定义与主题](customization.md#主题与样式)。

## 命令行 `vsa`

`dev`、`check`、`build`、`preview`，选项 `--port`、`--host`、`--root`、`--api`，见[快速开始](getting-started.md#vsa-命令)。
