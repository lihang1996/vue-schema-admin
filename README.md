# Vue Schema Admin

**用 Vue 3 和 TypeScript 开发管理后台。目标是让业务团队只写一次字段定义，就能在筛选、列表、新增、编辑和详情中复用。**

[使用示例](#usage) · [技术设计](docs/technical-design.md) · [开发进度](docs/development-plan.md#overview) · [MIT 许可证](LICENSE)

> **项目进度**　架构评审、UI 设计（视觉方向「工作簿」，见 [UI 设计规范](docs/ui-design.md)）、单包内核、模型编译、前端运行时、列表与表单组件、默认后台与可选服务端已完成：仓库外安装 tgz 后，空白项目只加一个模型文件和一个接口映射文件，就有菜单、筛选、列表和新建 / 编辑表单；同一份模型可按项目（渠道、租户）覆盖出不同的列与动作；接入宿主身份后，菜单和字段按能力裁剪，可切换工作区。Node 服务可按约定目录装配控制器、服务、校验与中间件。阶段 7 已实现详情页与动作面板，并从真实 tgz 完成了独立安装验证，零售 Demo 已通过 K08 验收，见[开发交接](docs/handover.md)；包尚未发布到 npm。

## 为什么做这个框架？

做商品管理时，一个“售价”字段通常要写好几遍。筛选区需要价格范围，列表要显示货币，新建时要检查精度，编辑时还要判断当前用户能否改价。如果这些规则分散在多个组件里，改一次金额单位就可能漏掉一个页面。

Vue Schema Admin 计划把这些规则集中在一份 TypeScript 模型（Schema）中。模型描述字段的含义和使用场景，接口映射负责与真实后端交换数据。框架根据两者生成标准管理页面。

项目借鉴了 Elpis 的目录约定，把通用能力集中到 **一个 npm 包** `@lh199.123/vue-schema-admin`。零售后台、ERP 和 CRM 可以各自维护业务代码、锁定框架版本，独立部署和升级。

## 适合哪些项目？

| 场景 | 框架计划提供 | 业务项目自己掌握 |
| --- | --- | --- |
| 从零搭建后台 | 默认布局、菜单、路由、资源管理页 | 品牌、登录、业务模型、接口 |
| 给现有 Vue 3 系统增加一页 | 可单独嵌入的资源页和控件 | 原有布局、路由、请求客户端和登录流程 |
| 后台已有 Java、Go 等服务 | 前端请求与数据映射约定，无需 Fastify | 现有 API、数据库和服务端授权 |
| 同时开发 Node 服务 | 可选的 Fastify 适配、路由装配、校验和错误处理 | 身份来源、业务规则、事务和持久化 |

## 首版规划

| 能力 | 开发者可以做什么 |
| --- | --- |
| 模型与页面 | 由模型生成菜单和页面，为同一资源配置不同视图。定义写错时定位到文件与字段 |
| 表格、搜索与表单 | 配置分页、排序、筛选、联动校验、详情、批量操作和自定义单元格 |
| 请求与异常恢复 | 取消过期查询，处理并发登录续期、版本冲突和保存后刷新失败，保留未提交的草稿 |
| 权限与工作区 | 控制页面、记录、字段与操作的访问范围，切换账号或工作区后丢弃旧请求结果 |
| 主题与扩展 | 定制品牌和明暗主题，注册业务控件，或用手写 Vue 页面实现复杂流程 |
| 开发工具 | 通过统一命令启动 Vite、检查模型并生成生产构建 |

前端权限控制决定用户能看到什么、能发起哪些操作。**后端仍须独立校验每次读写权限**，并在分页、统计和导出前限定数据范围。

<a id="usage"></a>
## 将来如何使用？

以一个已有登录和商品 API 的零售后台为例。项目初始化时接入一次应用配置、身份和请求客户端。之后新增标准管理页，主要写两个文件。

### 1. 准备业务项目

新版发布后，完整后台计划安装 `@lh199.123/vue-schema-admin` 以及兼容的 Vue 3、Vue Router 和 Element Plus。已有依赖可以复用，具体版本以发布时的兼容矩阵为准。

```text
retail-admin/
├── package.json
├── config/
│   └── config.default.ts      应用名称、首页、身份与请求配置
├── app/
│   ├── main.ts                应用入口，只需初始化一次
│   └── api/product.ts         ① 商品接口映射
└── model/
    └── product/
        └── model.ts           ② 商品字段、菜单、权限与动作
```

### 2. 在应用入口注册模型和接口

以下示例展示计划中的 API。Vite 收集约定目录下的文件，框架根据模型中的 `provider` 键找到对应的接口映射。

```ts
// app/main.ts
import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import config from '../config/config.default'

createAdminApp({
  config,
  models: import.meta.glob('/model/**/*.ts', { eager: true }),
  providers: import.meta.glob('/app/api/*.ts', { eager: true }),
  // 可选：完全自定义的页面，文件名即模型里 page 的值
  pages: import.meta.glob('/app/pages/*.vue', { eager: true }),
}).mount('#app')
```

### 3. 定义商品管理页

在 `app/api/product.ts` 中，将 `list`、`getOne` 等操作映射到现有商品 API。只读页面只提供读取操作；可写页面再提供 `create`、`update`、`remove`，框架据此出现新建、编辑按钮。联动候选（如按省份加载城市）放在 `options` 中，停用、导出等业务动作放在 `actions` 中。后端使用不同的分页参数或响应格式时，转换逻辑也放在这里。

在 `model/product/model.ts` 中声明商品主键、菜单、权限和字段规则。下表展示三个字段在不同场景下的用法。

| 字段 | 筛选 | 列表 | 新增与编辑 | 详情 |
| --- | --- | --- | --- | --- |
| 商品名称 | 关键词搜索 | 显示名称，点击查看详情 | 必填 | 完整名称 |
| 售价 | 最低价至最高价 | 将 4990 分显示为 ¥49.90 | 校验精度，仅有权限者可改价 | 按权限展示 |
| 库存 | 数量区间 | 标出低库存 | 新增可填初始值，后续通过独立动作调整 | 显示数量与更新时间 |

如果仓库主管还需要一张“库存巡检”页，可以在 `model/product/view/` 中增加视图，复用商品字段和接口。调整库存时需要填写原因、预览剩余数量，这部分交互可以用业务组件实现。

整页都要自己设计时（如库存预警看板），在模型里写 `page: 'stock-alert'` 并新建 `app/pages/stock-alert.vue`。菜单和权限仍由模型决定，默认列表不再加载；页面里用 `useAdminPage()` 拿到资源、接口映射和当前身份。

### 4. 检查、启动和构建

框架计划随包提供 `vsa` 命令行工具。安装提供该命令的新版后，可在业务项目根目录运行以下命令。

```bash
npx vsa check   # 检查模型、字段引用和配置
npx vsa dev     # 启动本地开发服务
npx vsa build   # 生成生产环境静态资源
```

### 5. 可选：Node 服务

同时开发 Node 服务时，按目录放置控制器、服务、校验与中间件，由宿主传入 Fastify：

```ts
// server.ts
import Fastify from 'fastify'
import { createAdminServer } from '@lh199.123/vue-schema-admin/server'

const server = await createAdminServer({ fastify: Fastify, env: process.env.VSA_ENV })
await server.listen()
process.once('SIGTERM', () => void server.close())
```

```ts
// app/router/product.ts
import { defineRoutes } from '@lh199.123/vue-schema-admin/server'

export default defineRoutes({
  'GET /api/v1/products': { handler: 'product.list' },
  'POST /api/v1/products': { handler: 'product.create', schema: 'productCreate' }, // 规则在 app/router-schema/product-create.ts
})
```

框架按固定顺序装配 `config → middleware → extend → service → controller → router-schema → router`。处理器、规则或中间件写错名字、路由重复时，启动即失败并指出文件。未登录先返回 401；写接口拒绝未声明的字段；错误响应统一为 `{ code, message, fields?, latest?, requestId }`。

## 一个包，按需使用

以下是同一个 npm 包的公开导入路径，无需分别安装或同步多个框架包的版本。

| 计划中的导入路径 | 用途 |
| --- | --- |
| `@lh199.123/vue-schema-admin` | 定义资源、视图和模型，执行纯逻辑校验 |
| `@lh199.123/vue-schema-admin/pages` | 启动完整后台，或在已有 Vue 应用中使用页面与组件 |
| `@lh199.123/vue-schema-admin/server` | 接入可选 Node 服务，纯服务端项目无需 Vue、Vue Router 或 Element Plus |
| `@lh199.123/vue-schema-admin/style.css` | 加载默认组件和主题样式 |

## 开发路线

- **阶段 0 · 已完成**　确定产品范围、框架与业务边界、单包架构。
- **阶段 1 · 已完成**　设计登录、工作台、商品列表、编辑和详情的高保真原型，定稿视觉规范。
- **阶段 2 · 已完成**　在仓库外安装真实 tgz，跑通第一张列表（npm 与 pnpm 均验证）。
- **阶段 3 · 已完成**　完善模型校验与项目配置覆盖：一份基础模型可按渠道或租户编译出不同的列与动作。
- **阶段 4 · 已完成**　实现请求、身份、权限与工作区隔离：并发登录过期只续期一次，切换工作区后旧数据不会出现。
- **阶段 5 · 已完成**　实现筛选、列表、表单与动作：条件和排序写进地址栏，金额超精度不截断，批量失败只重试失败项，写入结果未知时不自动重放。
- **阶段 6 · 已完成**　空白项目只加模型与接口即得完整页面，可用自定义页面替换默认页；开发时增删模型即时生效并在终端报错；可选 Node 服务按目录装配，纯前端与纯服务端互不依赖。
- **阶段 7 · 进行中**　T7.0 已实现，T7.1 独立安装已完成。T7.2 零售 Demo 已通过 K08，CRM 接入和全量验收尚未开始。

零售 Demo 已通过真实 HTTP 验证页面操作的实际结果。例如，库存从 12 减至 9 后，即使网络中断或重复提交，也应能核实第一次操作的结果，避免再次扣减。详细用例见[业务场景与验收设计](docs/technical-design.md#s14)。

## 深入阅读

- [技术设计书](docs/technical-design.md) · 目录约定、模型协议、公开入口和服务端边界
- [开发与验收计划](docs/development-plan.md) · 各阶段交付物和通过条件
- [UI 设计任务书](docs/ui-design.md) · 页面场景、交互要求和原型评审方式
- [编码规范](docs/coding-standards.md) · 代码组织、类型约束和测试要求

## 许可证

[MIT](LICENSE) © lihang1996
