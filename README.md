# Vue Schema Admin

**用 Vue 3 和 TypeScript 开发管理后台。字段只定义一次，筛选、列表、新增、编辑和详情复用同一份定义。**

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Vue](https://img.shields.io/badge/vue-3.5-42b883)](https://vuejs.org/) [![Node](https://img.shields.io/badge/node-24-brightgreen)](https://nodejs.org/) [![Status](https://img.shields.io/badge/status-alpha%20%C2%B7%20%E6%9C%AA%E5%8F%91%E5%B8%83-orange)](#状态限制与计划)

[快速开始](docs/getting-started.md) · [接入已有后端](docs/backend.md) · [嵌入已有 Vue 系统](docs/embed.md) · [API 速查](docs/api.md) · [独立 Demo](https://github.com/lihang1996/vue-schema-admin-demo)

> 包尚未发布到 npm，目前通过本地 tgz 安装。接入测试使用仓库外的真实 tgz 和独立依赖树：接入方式见[接入复核](docs/t7.4-access.md)，全部验收用例与发布前审计见[最终验收报告](docs/phase-7/recheck.md)。

## 目录

- [页面效果](#页面效果) · [解决什么问题](#解决什么问题) · [适合哪些项目](#适合哪些项目) · [核心能力](#核心能力)
- [技术栈与运行环境](#技术栈与运行环境) · [架构](#架构) · [安装](#安装) · [快速开始](#快速开始) · [vsa 命令](#vsa-命令)
- [一张标准的增删改查页](#一张标准的增删改查页) · [自定义](#自定义) · [权限、身份认证与工作区](#权限身份认证与工作区)
- [嵌入已有 Vue 系统](#嵌入已有-vue-系统) · [可选的 Fastify 服务端](#可选的-fastify-服务端) · [主题与样式](#主题与样式) · [常见问题](#常见问题)
- [独立 Demo](#独立-demo) · [文档](#文档) · [状态、限制与计划](#状态限制与计划)

## 页面效果

以下截图来自独立 Demo 的真实运行页面：生产构建，Chrome，视口 1440 × 960（手机图为 390 × 844），2 倍像素。

| 商品列表 | 商品详情与库存流水 |
| --- | --- |
| ![商品列表](docs/images/list.png) | ![商品详情](docs/images/detail.png) |

| 编辑抽屉 | 调整库存（先预览再确认） |
| --- | --- |
| ![编辑抽屉](docs/images/edit.png) | ![调整库存](docs/images/adjust-stock.png) |

| 暗色主题 | 嵌入已有 CRM |
| --- | --- |
| ![暗色主题](docs/images/dark.png) | ![嵌入 CRM](docs/images/crm.png) |

<img src="docs/images/mobile.png" alt="手机宽度下的卡片列表" width="360" />

## 解决什么问题

做一张“商品管理”时，一个售价字段通常要写好几遍：筛选区是价格范围，列表要显示成货币，新建时要校验精度，编辑时要判断当前用户能不能改价。规则分散在各个页面里，改一次金额单位就可能漏掉一处。

Vue Schema Admin 把字段的含义和各处的用法集中到一份模型里，接口映射负责与后端交换数据，框架据此生成页面：

```text
model/supplier/model.ts     字段、五个场景、菜单、动作        ┐
app/api/supplier.ts         列表、详情、写入怎样调用接口       ├─→  菜单 · 筛选 · 分页 · 新增 · 编辑 · 详情
app/main.ts                 接线，只写一次                    ┘
```

设计上的几个取舍：

| 取舍 | 含义 |
| --- | --- |
| 一份定义，多处复用 | 字段的类型、规则、权限与各场景的表现写在一处；页面由编译结果生成，不手写 |
| 一个 npm 包 | 根入口、页面入口、服务端入口与样式都在 `@lh199.123/vue-schema-admin` 里，按需安装依赖，不拆包 |
| 框架做通用的，业务留在业务仓库 | 换成供应商仍然成立的能力进框架；角色、库存规则、审批流程留在自己的项目里 |
| 约定必须可检查 | 文件位置、加载顺序、公开 API 都由类型、测试或启动诊断保证，写错时指出文件与字段 |
| 权限前后端各管一段 | 前端按能力裁剪用户看得到什么，服务端必须独立校验每次读写 |

## 适合哪些项目

| 场景 | 框架提供 | 业务项目自己掌握 |
| --- | --- | --- |
| 从零搭建后台 | 默认布局、菜单、路由与资源页，`vsa` 命令启动与构建 | 品牌与登录、业务模型、接口 |
| 给已有 Vue 3 系统增加一页 | 在宿主路由里嵌入一页，沿用宿主的登录、请求客户端与主题 | 原有布局、路由、请求封装 |
| 后端已有 Java、Go、Node 服务 | 请求客户端与接口映射约定，不需要 Fastify | 现有 API、鉴权与数据范围 |
| 同时开发 Node 接口 | 可选的 Fastify 装配、校验规则与统一错误体 | 控制器、服务、事务与持久化 |

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 模型驱动页面 | 资源、字段、五个场景（筛选、列表、新增、编辑、详情）、动作与视图；`defineResource` 写错时类型检查直接报错 |
| 诊断 | 未知键、错误引用、联动成环、菜单成环等，给出错误码、文件、字段路径、修复建议与相近候选 |
| 项目覆盖 | 同一个模型按渠道或租户覆盖出不同的列、字段与动作，`vsa check` 把每个项目都编译一遍 |
| 列表 | 筛选与排序写进地址栏、稳定分页、游标模式、视图页签、批量动作与失败重试 |
| 表单 | 八类内置控件、联动、远程候选、自定义控件；全部字段一起校验，金额超精度不截断 |
| 写入 | 版本冲突保留草稿，可基于最新版本保存；超时或断网后标记“结果未知”，不自动重放 |
| 身份、权限与工作区 | 按能力裁剪菜单、字段与动作；切换工作区或换账号后旧响应不会写进新界面 |
| 详情与动作面板 | 列表点名称进入详情；需要参数的动作由面板实现，框架负责读取记录、焦点与失效查询 |
| 嵌入 | `createAdminApp({ urlKey })` 只渲染内容区，样式限定在实例根节点，卸载后宿主恢复原样 |
| 可选服务端 | 按固定顺序装配配置、中间件、扩展、服务、控制器、校验规则与路由；启动即报告全部问题 |
| 工具 | `vsa check`、`vsa dev`、`vsa build`、`vsa preview` |

## 技术栈与运行环境

| 项目 | 要求 |
| --- | --- |
| Vue 3.5、Vue Router 4.4、Element Plus 2.9 | 页面入口依赖，按需安装 |
| Vite 7 或 8、@vitejs/plugin-vue 6 | `vsa` 命令使用 |
| Node.js | `^22.18.0 || >=24.0.0`，推荐 24（本次验收 24.14.0，另实测 22.18.0、22.24.0、24.24.0）。可选服务端直接加载 `.ts`，依赖 Node 默认开启的类型剥离；Node 22.18 之前的服务端入口会给出指向 Node 版本的明确提示 |
| TypeScript | 建议 5.9 |
| Fastify 5 | 只在同时开发 Node 接口时安装，由宿主传入 |

框架自身零运行时依赖，不带状态库、请求库或校验库。完整的版本矩阵与安装方式见[快速开始](docs/getting-started.md#环境要求)。

## 架构

```mermaid
flowchart LR
  subgraph host[业务项目]
    main[app/main.ts 接线]
    model[model/*.ts 模型]
    provider[app/api/*.ts 数据提供器]
    session[session.ts 会话来源]
    extra[自定义控件 · 面板 · 页面]
  end
  subgraph pkg["@lh199.123/vue-schema-admin"]
    root[根入口<br/>defineResource · compileModel · 诊断]
    pages[页面入口<br/>createAdminApp · 布局 · 资源页]
    server[服务端入口<br/>createAdminServer · 装配 · 校验]
    cli[vsa 命令<br/>check · dev · build · preview]
    css[style.css<br/>设计变量与组件样式]
  end
  api[(已有后端 API)]
  node[Node 接口<br/>控制器 · 服务 · 路由]

  main --> pages
  model --> pages
  provider --> pages
  session --> pages
  extra --> pages
  pages --> root
  css --> pages
  cli --> root
  pages -- HTTP --> api
  node -- 按目录装配 --> server
  server -- 提供监听、校验与统一错误体 --> api
```

| 入口 | 导入 | 需要 | 内容 |
| --- | --- | --- | --- |
| 根入口 | `@lh199.123/vue-schema-admin` | 无 | `defineResource`、`defineView`、`defineProject`、`defineConfig`、`compileModel`、`formatDiagnostic`、字段校验与金额格式化 |
| 页面入口 | `@lh199.123/vue-schema-admin/pages` | Vue、Vue Router、Element Plus | `createAdminApp`、`useAdminPage`、`usePanel`、`PanelFooter`、`RequestError`、`createRequestClient` |
| 服务端入口 | `@lh199.123/vue-schema-admin/server` | Node | `createAdminServer`、`Controller`、`Service`、`HttpError`、`defineRoutes` 等 |
| 样式 | `@lh199.123/vue-schema-admin/style.css` | — | 设计变量与组件样式，只作用于 `.vsa-app` |

依赖都是可选的：纯前端项目不装 Fastify，纯服务端项目不装 Vue、Vue Router、Element Plus 与 Vite。全部导出见 [API 速查](docs/api.md)。

### 一个业务项目的样子

```text
retail-admin/
├── package.json
├── tsconfig.json
├── vendor/                     本地 tgz（发布到注册表后不需要）
├── config/
│   ├── config.default.ts       应用配置：标题、部署路径、接口基址、主题
│   └── config.<env>.ts         某个环境的服务端配置
├── model/
│   └── product/
│       ├── model.ts            资源：主键、字段、菜单、动作
│       ├── view/stock-check.ts 视图：列与动作的子集
│       └── project/east.ts     项目覆盖：渠道或租户的差异
└── app/
    ├── main.ts                 接线，只写一次
    ├── session.ts              会话来源
    ├── api/product.ts          数据提供器
    ├── pages/*.vue             自定义页面
    ├── widgets/                自定义控件
    └── panels/                 动作面板与详情侧列
```

业务项目只通过公开入口使用框架，不需要也无法引用框架源码。完整的目录约定见[快速开始](docs/getting-started.md#目录约定)。

## 安装

框架尚未发布到 npm。两种方式取其一：

| 方式 | 命令 |
| --- | --- |
| 本地 tgz（现在可用） | 把 tgz 放进项目的 `vendor/`，`package.json` 写 `"@lh199.123/vue-schema-admin": "file:./vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz"`，再执行 `npm install` |
| npm 注册表（发布后） | `npm install --save-exact @lh199.123/vue-schema-admin@<版本>` |

页面入口的依赖单独安装：`npm install vue vue-router element-plus`，开发工具 `npm install -D vite @vitejs/plugin-vue`。使用可选服务端时再装 `fastify`。

同版本号的不同批次内容可能不同，拿到 tgz 后核对摘要；换包时改一个文件名，否则 `npm install` 不会重新读取内容：

```sh
shasum -a 256 vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz
```

## 快速开始

四个文件，十分钟。下面是要点，完整步骤见[快速开始](docs/getting-started.md)。

```ts
// config/config.default.ts
import { defineConfig } from '@lh199.123/vue-schema-admin'

export default defineConfig({ title: '供应商后台', base: '/admin/', apiBase: '/api/' })
```

```ts
// app/main.ts
import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import config from '../config/config.default'

createAdminApp({
  config,
  models: import.meta.glob('/model/**/*.ts', { eager: true }),
  providers: import.meta.glob('/app/api/*.ts', { eager: true }),
}).mount('#app')
```

再写一个模型和一个数据提供器（见下一节），然后：

```sh
npx vsa check
npx vsa dev --api http://127.0.0.1:7001
```

打开 `http://localhost:5173/admin/suppliers`，菜单、筛选、排序与分页已经可以用了。

## vsa 命令

| 命令 | 作用 |
| --- | --- |
| `vsa check` | 合并配置、编译模型与每个项目覆盖；有错误时给出错误码、文件、字段路径与修复建议 |
| `vsa dev` | 开发服务。定义文件增删改后重新检查并在终端报告；`--api` 把接口请求转发给独立的服务 |
| `vsa build` | 先检查再产出生产包到 `dist/`，页面模板由框架提供 |
| `vsa preview` | 在本机预览 `dist/` |

选项：`--port`、`--host`、`--root`、`--api`。缺少可选依赖时命令会列出缺口与安装命令，不会带着模糊的错误进入 Vite。

## 一张标准的增删改查页

只写两个文件。下面是节选，完整示例见[模型](docs/model.md)与[数据提供器](docs/data-provider.md)。

### 模型：字段与场景

```ts
// model/supplier/model.ts
import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'supplier',
  label: '供应商',
  identity: 'id',
  provider: 'supplier',
  menu: { path: '/suppliers', icon: 'truck', ability: 'supplier.view' },
  actions: [
    { id: 'create', label: '新建供应商', scope: 'page', ability: 'supplier.create' },
    { id: 'edit', label: '编辑', scope: 'row', ability: 'supplier.edit' },
    { id: 'remove', label: '删除', scope: 'row', ability: 'supplier.remove', danger: true, confirm: '删除后不能恢复。' },
  ],
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 110 } },
    {
      id: 'name',
      kind: 'text',
      label: '供应商名称',
      list: { width: 240 },
      filter: { op: 'contains' },
      form: { required: true, span: 24 },
      rules: { maxLength: 60 },
    },
    {
      id: 'annualAmount',
      kind: 'money',
      label: '年合作金额',
      currency: 'CNY',
      scale: 2,
      list: { width: 130, sortable: true },
      filter: { op: 'between' },
      form: { required: true },
      // 没有这个能力的用户能看，编辑时只读
      ability: { write: 'supplier.amount.write' },
    },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      filter: { op: 'in' },
      form: false,
      options: [
        { value: 'active', label: '合作中', tone: 'success' },
        { value: 'inactive', label: '已停用' },
      ],
    },
  ],
})
```

同一个字段在不同场景里的用法一目了然：

| 字段 | 筛选 | 列表 | 新增与编辑 | 详情 |
| --- | --- | --- | --- | --- |
| 供应商名称 | 关键字 | 主列，点击进入详情 | 必填，最多 60 字 | 显示 |
| 年合作金额 | 最低至最高 | 按币种格式化，可排序 | 必填；`49.90` 存为 `4990`，超精度报错不截断；无权限时只读 | 显示 |
| 状态 | 多选 | 状态标签 | 不出现，只能由动作改变 | 显示 |

字段类型有七种：`id`、`text`、`integer`、`money`、`enum`、`boolean`、`datetime`。视图（`defineView`）为同一资源挑出列与动作的子集，项目覆盖（`defineProject`）按渠道或租户改文案、增减字段。

### 数据提供器：接口映射

```ts
// app/api/supplier.ts
import type { DataProvider } from '@lh199.123/vue-schema-admin/pages'

interface Supplier {
  id: string
  version: number
  name: string
  annualAmount: number
  status: string
}

export default {
  async list({ page, pageSize, filters }, ctx) {
    const params: Record<string, string | number> = { page, pageSize }
    for (const { field, op, value } of filters) {
      if (op === 'contains') params.keyword = String(value)
      else if (op === 'in' && Array.isArray(value)) params.status = value.join(',')
    }
    const body = await ctx.request<{ data: { items: Supplier[]; total: number } }>({ url: 'suppliers', query: params, signal: ctx.signal })
    return { rows: body.data.items, total: body.data.total }
  },
  async getOne(id, ctx) {
    const record = await ctx.request<Supplier>({ url: `suppliers/${encodeURIComponent(id)}`, signal: ctx.signal })
    return { record, version: String(record.version) }
  },
  async create(values, ctx) {
    await ctx.request({ method: 'POST', url: 'suppliers', body: values, operation: ctx.operation })
  },
  async update(id, patch, ctx) {
    await ctx.request({ method: 'PATCH', url: `suppliers/${encodeURIComponent(id)}`, body: { ...patch, version: Number(ctx.version) }, operation: ctx.operation })
  },
  async remove(id, ctx) {
    await ctx.request({ method: 'DELETE', url: `suppliers/${encodeURIComponent(id)}`, operation: ctx.operation })
  },
} satisfies DataProvider<Supplier>
```

接口的地址、参数名和返回结构只出现在这个文件里。`ctx.request` 是框架的请求客户端：自动附加凭证与请求标识、超时、取消、错误分类，`401` 只续期一次。后端返回 `409` 时框架自动进入冲突流程，不需要在这里处理。

### 接入 Java、Go 或 Node 后端

后端不需要改动协议，常见的差异在提供器里转换：

| 后端的写法 | 提供器里怎么写 |
| --- | --- |
| `{ data: { items, total } }` | `return { rows: body.data.items, total: body.data.total }` |
| `offset` / `limit` | `query: { offset: (page - 1) * pageSize, limit: pageSize }` |
| 只有游标，没有总数 | `return { rows, total: null, next }` |
| 金额是元的字符串 | 转成最小单位的整数 |
| 响应头里有版本号 | `getOne` 返回 `{ record, version }` |

后端需要配合的只有几件事：从请求头读取凭证并返回 `401`、按真实身份限定数据范围、版本不一致返回 `409` 或 `412`、字段错误返回 `{ message, fields: [{ path, message }] }`。详见[接入已有后端](docs/backend.md)。

## 自定义

按影响范围从小到大选择：

| 需求 | 方式 |
| --- | --- |
| 改列标题、顺序、宽度 | 字段的 `list` 投影 |
| 换一种输入控件 | 自定义控件：`createAdminApp({ controls })` + `form.control` |
| 动作需要填参数、先预览再确认 | 动作面板：`action.panel` + `createAdminApp({ panels })`，用 `usePanel()` 取记录与写入上下文 |
| 详情页附带流水、备注 | 详情侧列：`aside` |
| 整页自己设计 | 自定义页面：`page` + `app/pages/<键>.vue`，用 `useAdminPage()` 取资源与查询能力 |

自定义控件与内置控件使用同一组属性与事件（`value`、`disabled`、`invalid`、`options` 等，发出 `update:value` 与 `blur`），只更新草稿，不负责保存。

```ts
createAdminApp({
  // …
  controls: { 'star-picker': StarPicker },
  panels: { 'supplier-note': SupplierNotePanel, 'supplier-notes': SupplierNotesPanel },
  pages: import.meta.glob('/app/pages/*.vue', { eager: true }),
})
```

## 权限、身份认证与工作区

框架不提供登录界面，也不认识角色名。宿主提供会话来源，框架只认能力键：

```ts
createAdminApp({
  // …
  session: {
    async load({ signal }) {
      const res = await fetch('/api/session', { signal })
      return res.status === 401 ? null : res.json() // { user, abilities, workspaces, workspace }
    },
    headers: () => ({ authorization: `Bearer ${token()}` }),
    login: () => location.assign('/admin/login.html'),
    switchWorkspace: (id, { signal }) => fetch(`/api/session/workspace/${id}`, { method: 'POST', signal }).then((r) => r.json()),
  },
})
```

| 控制位置 | 模型里的键 | 没有能力时 |
| --- | --- | --- |
| 菜单与页面 | `menu.ability` | 菜单不显示，直接打开地址显示拒绝原因 |
| 字段 | `ability.read`、`ability.write` | 不可读的字段从各场景移除；可读不可写的字段编辑时只读并写明所需能力 |
| 动作 | `action.ability` | 不显示 |

会话里有多个工作区时页面出现切换入口。切换时取消旧查询、清空选择与草稿、按新能力重新裁剪，旧工作区的迟到响应不会写进新界面。未登录时页面不发任何业务数据请求。详见[身份与权限](docs/auth.md)。

## 嵌入已有 Vue 系统

在宿主的路由组件里创建一个嵌入实例，沿用宿主的构建配置、Vue 与 Element Plus 版本、登录和请求客户端：

```ts
import { createAdminApp, RequestError } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'

onMounted(() => {
  app = createAdminApp({
    urlKey: 'customers', // 只渲染内容区，状态写进地址栏参数 vsa.customers
    config: { title: '客户通 CRM' },
    models: { '/model/customer/model.ts': { default: customer } },
    providers: { '/app/api/customer.ts': { default: provider } },
    controls: { 'org-picker': OrgPicker },
    session: { load: async () => ({ user, abilities }) }, // 包装宿主的当前账号
    request: hostClient, // 宿主自己的请求客户端
  })
  app.mount(el)
})
onBeforeUnmount(() => app?.dispose())
```

框架样式只作用于 `.vsa-app`，不写 `:root`、`html`、`body`；实例卸载后宿主的路由、主题与弹层不受影响。完整示例与核对清单见[嵌入已有 Vue 系统](docs/embed.md)。

## 可选的 Fastify 服务端

同时开发 Node 接口时，按固定位置放控制器、服务、校验规则与中间件，框架负责装配、校验与统一错误体：

```ts
// serve.ts
import Fastify from 'fastify'
import { createAdminServer } from '@lh199.123/vue-schema-admin/server'

const server = await createAdminServer({ fastify: Fastify, env: process.env['VSA_ENV'] ?? 'local' })
await server.listen()
```

```ts
// app/router/api.ts
import { defineRoutes } from '@lh199.123/vue-schema-admin/server'

export default defineRoutes({
  'GET /api/suppliers': { handler: 'supplier.list', schema: 'supplierList', middleware: ['auth'] },
  'PATCH /api/suppliers/:id': { handler: 'supplier.update', schema: 'supplierPatch', middleware: ['auth'] },
})
```

装配顺序固定为 `config → middleware → extend → service → controller → router-schema → router`，与文件的导入顺序无关。处理器写错名字、路由重复、写接口没有请求体规则、规则登记了却没有被引用，都在启动时一次报告全部问题。详见[可选服务端](docs/server.md)。

## 主题与样式

```ts
export default defineConfig({ title: '供应商后台', base: '/admin/', apiBase: '/api/', theme: 'auto' })
```

`theme` 取 `auto`、`light` 或 `dark`。组件只引用语义变量，换品牌时在自己的样式文件里覆盖 `.vsa-app` 上的五个品牌变量：

```css
.vsa-app {
  --vsa-primary: #1f6f78;
  --vsa-primary-hover: #17585f;
  --vsa-primary-subtle: #e3f1f2;
  --vsa-on-primary: #ffffff;
  --vsa-link: #17585f;
}
```

业务组件可以直接使用框架的按钮、输入框、提示块、标签等样式类，明暗主题自动适配。变量表与样式类见[自定义与主题](docs/customization.md#主题与样式)，令牌定义见 [UI 设计规范](docs/ui-design.md)。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| `vsa` 提示缺少依赖 | 照着命令打印的安装命令执行，不要用 `--legacy-peer-deps` 或 `--force` 绕过 |
| `vsa` 提示存在 `index.html` | 页面模板由框架提供，删除它 |
| 页面空白或没有样式 | 入口里引入 `@lh199.123/vue-schema-admin/style.css` |
| 列表只读 | 数据提供器只实现了 `list`；实现 `getOne` 与 `update` 才有编辑，实现 `create` 才有新建 |
| 提示“这条记录已被他人修改” | 版本冲突。草稿已保留，可以“基于版本 N 保存” |
| 服务端启动提示“当前 Node 不能直接加载 TypeScript 文件” | 需要 Node 22.18 及以上或 24 及以上；或给 `createAdminServer` 传入 `importModule` |
| 嵌入时提示 `VSA_E_MODEL_FILE` | `models` 的键要写成 `model/<资源>/model.ts`，见嵌入文档 |
| 想让某一列显示进度条 | 默认列表不支持定制单元格，写一个自定义页面 |

更多见[常见问题](docs/faq.md)。

## 独立 Demo

[lihang1996/vue-schema-admin-demo](https://github.com/lihang1996/vue-schema-admin-demo) 是独立的业务仓库，只通过本地 tgz 使用框架，包含两个接入场景：

| 场景 | 内容 |
| --- | --- |
| 零售后台 | 商品维护与库存巡检两个视图，库存调整先预览再确认；真实 HTTP、单进程 JSON 持久化、演示账号、两个工作区 |
| 模拟 CRM | 模拟已有系统作为宿主：保留登录、主题与组织树，嵌入客户管理页与自定义负责人控件 |

Demo 的启动步骤、演示账号与业务流程见它的 [README](https://github.com/lihang1996/vue-schema-admin-demo#readme)。

## 文档

| 文档 | 内容 |
| --- | --- |
| [快速开始](docs/getting-started.md) | 环境、获取安装包、十分钟跑起第一张页面、目录约定、`vsa` 命令 |
| [接入已有后端](docs/backend.md) | 后端需要配合的约定、状态码与分类、本地联调用的最小接口 |
| [模型](docs/model.md) | 字段类型、五个场景、动作、视图、项目覆盖、诊断 |
| [数据提供器](docs/data-provider.md) | 契约、请求客户端、完整示例、offset/limit 与游标、版本冲突 |
| [身份与权限](docs/auth.md) | 会话来源、登录页、能力裁剪、工作区切换、登录过期 |
| [自定义与主题](docs/customization.md) | 自定义控件、动作面板、详情侧列、自定义页面、主题与样式类 |
| [嵌入已有 Vue 系统](docs/embed.md) | 在宿主路由里嵌入一页，沿用宿主的登录与请求客户端 |
| [可选服务端](docs/server.md) | 装配顺序、控制器、服务、校验规则、路由、请求与响应约定 |
| [API 速查](docs/api.md) | 三个入口的全部导出、选项与配置键 |
| [常见问题](docs/faq.md) | 安装、类型检查、页面与数据、嵌入、升级 |

面向框架维护者的文档：[技术设计](docs/technical-design.md) · [开发与验收计划](docs/development-plan.md) · [编码规范](docs/coding-standards.md) · [UI 设计规范](docs/ui-design.md) · [开发交接](docs/handover.md)

## 状态、限制与计划

**当前状态**：alpha，尚未发布到 npm。页面、模型、身份与工作区、嵌入、可选服务端与 `vsa` 命令已经可以按本文档接入。[当前 UI 修复与复测](docs/phase-7/ui-review.md)覆盖 CRM、筛选和表单。阶段 7 的上一轮全量回归已完成，首版 45 项验收用例都有本次执行的证据，独立 Demo 的零售后台与模拟 CRM 从仓库外用同一份真实 tgz 验证通过，见[最终验收报告](docs/phase-7/recheck.md)。

| 阶段 | 状态 |
| --- | --- |
| 0 架构与范围、1 UI 设计 | 完成 |
| 2 单包内核与真实 tgz | 完成 |
| 3 定义、编译与项目覆盖 | 完成 |
| 4 运行时：身份、查询、权限 | 完成 |
| 5 列表、筛选、表单与动作 | 完成 |
| 6 默认后台、自动生成页与可选服务端 | 完成 |
| 7 独立 Demo 与验收 | 已完成：详情页、独立安装、零售 Demo、CRM Demo、接入复核与全量回归，见[最终验收报告](docs/phase-7/recheck.md) |

**已知限制**：

| 限制 | 说明 |
| --- | --- |
| 未发布到 npm | 只能用本地 tgz；版本号相同的包内容可能不同，以 SHA-256 区分 |
| 默认列表不能定制单元格 | 按字段类型显示文本、标签或金额；进度条之类的展示需要自定义页面 |
| 自定义控件不进筛选栏 | `form.control` 只作用于新增与编辑；筛选栏的控件由字段类型与运算符决定，替换内置控件需用内置键注册 |
| 页面部件不单独导出 | `schema-table`、`schema-form` 等部件只在框架的资源页里使用，公开的是 `createAdminApp` 嵌入方式 |
| 界面文案只有中文 | 框架自身的提示与状态文案只有中文；`locale` 只影响数字与日期的格式和 Element Plus 的语言 |
| Node.js 低于 22.18 时不能用可选服务端 | 默认加载器依赖 Node 的类型剥离；这类 Node 上 `vsa` 命令与根入口仍可用，服务端需要传入 `importModule` |
| 首版不做 | 可视化设计器、通用工作流引擎、远程页面定义、灰度与回退演练、跨应用微前端 |

**后续计划**：发布 alpha 版本。本地 UI 复测候选为 `0.1.0-alpha.3`。对外发布需另行授权、确认版本和复测最终产物；正式版前还要补齐[最终验收报告](docs/phase-7/recheck.md)列出的未验证项。之后考虑远程候选的完整形态、业务命令与结果核实，登记在[技术设计 第 18 章](docs/technical-design.md#s18)。

## 参与开发

```sh
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm pack:tgz                 # 构建并打出 tgz 到 artifacts/
pnpm verify:consumers         # 仓库外的依赖矩阵验证
pnpm verify:access            # 只凭公开文档与 tgz，从仓库外重新接入一遍（需要 Chrome 与网络）
```

## 许可证

[MIT](LICENSE) © lihang1996
