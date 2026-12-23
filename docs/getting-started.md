# 快速开始

[返回 README](../README.md) · [接入已有后端](backend.md) · [模型](model.md) · [数据提供器](data-provider.md)

本文从一个空目录开始，只写四个文件，跑起第一张管理页：菜单、筛选、分页和排序都由框架生成。身份、写入、自定义控件等能力在后面的文档里逐步加上。

## 环境要求

| 项目 | 要求 | 说明 |
| --- | --- | --- |
| Node.js | 包声明 `^22.18.0 \|\| >=24.0.0`，推荐 24 | 这个范围由可选服务端决定：它默认直接加载 `.ts`，需要 Node 默认开启 TypeScript 类型剥离（22.18 起、24）。根入口与 `vsa` 命令本身在 Node 20.19 以上就能运行（`vsa` 依赖 Vite 7 或 8），实测 22.24.0、24.14.0、24.24.0 全部可用。见[服务端](server.md) |
| 包管理器 | npm 7 及以上，或 pnpm 10 及以上 | 框架只声明可选依赖，npm 7 起不会强制安装它们 |
| Vue 3.5、Vue Router 4.4、Element Plus 2.9 及以上 | 使用页面入口时安装 | 只用根入口做编译或校验时都不需要 |
| Vite 7 或 8、@vitejs/plugin-vue 6 | 使用 `vsa` 命令时安装 | 缺少时命令会列出要装的包 |
| TypeScript | 建议 5.9 | TypeScript 6 下 Element Plus 的组件类型推导会失败 |
| Fastify 5 | 只在同时开发 Node 服务时安装 | 纯前端项目不需要 |

下文的版本号是本次验收使用的组合，写在 `package.json` 里方便复现；允许的范围以包的 `peerDependencies` 为准。

## 获取安装包

框架始终保持一个 npm 包：`@lh199.123/vue-schema-admin`。目前处于 alpha 阶段，**尚未发布到 npm 注册表**，只能通过本地 tgz 安装。

| 方式 | 命令 | 适用 |
| --- | --- | --- |
| 本地 tgz（现在可用） | `npm install ./vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz` | 拿到交付的 tgz 文件 |
| npm 注册表（发布后） | `npm install --save-exact @lh199.123/vue-schema-admin@0.1.0-alpha.3` | 发布之后 |

本地 tgz 的做法：把文件放进项目的 `vendor/` 目录并一起提交，`package.json` 用相对路径引用。这样其他机器和 CI 执行 `npm ci` 时不需要再找安装包。拿到文件后先核对摘要，不同批次即使版本号相同，内容也可能不同。换包时改一个文件名：文件名不变只替换内容时，`npm install` 不会重新读取它（见[常见问题](faq.md)）：

```sh
shasum -a 256 vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz
```

## 十分钟跑起第一张页面

### 1. 新建项目

```sh
mkdir supplier-admin && cd supplier-admin
mkdir -p vendor app/api app/lib config model/supplier
```

把 tgz 放进 `vendor/`，然后写 `package.json`：

```json file=package.json
{
  "name": "supplier-admin",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vsa dev",
    "check": "vsa check",
    "build": "vsa build",
    "preview": "vsa preview",
    "typecheck": "vue-tsc --noEmit"
  },
  "dependencies": {
    "@lh199.123/vue-schema-admin": "file:./vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz",
    "element-plus": "2.14.9",
    "vue": "3.5.47",
    "vue-router": "4.6.5"
  },
  "devDependencies": {
    "@vitejs/plugin-vue": "6.1.1",
    "typescript": "5.9.3",
    "vite": "8.4.3",
    "vue-tsc": "3.4.1"
  }
}
```

```json file=tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "allowImportingTsExtensions": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["app/**/*.ts", "app/**/*.vue", "model/**/*.ts", "config/**/*.ts"]
}
```

`types` 里的 `vite/client` 提供 `import.meta.glob` 的类型；`skipLibCheck` 用来跳过第三方库声明文件里与业务无关的问题；`allowImportingTsExtensions` 允许导入时写 `.ts` 扩展名，模型与配置文件将来要被可选服务端按 Node 的规则加载。

### 2. 安装

```sh
npm install
```

npm 只安装 `package.json` 里列出的依赖，不会带上 Fastify，也不会带入 Vite 或 Vue 插件之外的开发工具。

### 3. 写配置与入口

```ts file=config/config.default.ts
import { defineConfig } from '@lh199.123/vue-schema-admin'

export default defineConfig({
  title: '供应商后台',
  // 页面部署在 /admin/ 下，接口放在 /api/ 下
  base: '/admin/',
  apiBase: '/api/',
})
```

```ts file=app/main.ts
import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import config from '../config/config.default'

createAdminApp({
  config,
  models: import.meta.glob('/model/**/*.ts', { eager: true }),
  providers: import.meta.glob('/app/api/*.ts', { eager: true }),
}).mount('#app')
```

整个应用只在这里接线一次：配置、模型和数据提供器（接口映射）。页面模板 `index.html` 由框架提供，项目里不要再写。

### 4. 写模型与接口映射

模型描述“有哪些字段、各在什么场景出现”；接口映射描述“怎么向后端取数和写入”。

```ts file=model/supplier/model.ts
import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'supplier',
  label: '供应商',
  identity: 'id',
  provider: 'supplier',
  menu: { path: '/suppliers', icon: 'truck' },
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 110 } },
    { id: 'name', kind: 'text', label: '供应商名称', list: { width: 240 }, filter: { op: 'contains' } },
    {
      id: 'region',
      kind: 'enum',
      label: '地区',
      filter: { op: 'eq' },
      options: [
        { value: 'east', label: '华东' },
        { value: 'south', label: '华南' },
        { value: 'north', label: '华北' },
      ],
    },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      filter: { op: 'in' },
      options: [
        { value: 'active', label: '合作中', tone: 'success' },
        { value: 'inactive', label: '已停用' },
      ],
    },
  ],
})
```

```ts file=app/api/supplier.ts
import type { DataProvider } from '@lh199.123/vue-schema-admin/pages'

interface Supplier {
  id: string
  name: string
  region: string
  status: string
}

export default {
  async list({ page, pageSize, filters }, ctx) {
    // 框架的查询 → 后端的查询参数
    const params: Record<string, string | number> = { page, pageSize }
    for (const { field, op, value } of filters) {
      if (op === 'contains') params.keyword = String(value)
      else if (op === 'in' && Array.isArray(value)) params[field] = value.join(',')
      else if (op === 'eq') params[field] = String(value)
    }
    const body = await ctx.request<{ data: { items: Supplier[]; total: number } }>({ url: 'suppliers', query: params, signal: ctx.signal })
    // 后端的返回 → 框架的契约
    return { rows: body.data.items, total: body.data.total }
  },
} satisfies DataProvider<Supplier>
```

`app/api/supplier.ts` 的文件名就是模型里的 `provider: 'supplier'`。接口的地址、参数名和返回结构都只出现在这个文件里。

### 5. 准备一个接口

页面需要 `/api/suppliers` 返回数据。[接入已有后端](backend.md)给出了一套本地联调用的最小接口，只用 Node 内置模块。把它保存为 `mock-api.mjs` 放在项目外或项目的任意位置，然后启动：

```sh
node mock-api.mjs
```

这套接口的读取不需要登录，所以快速开始可以先不接身份；写接口需要登录，[身份与权限](auth.md)会把它接上。

### 6. 检查、启动、构建

```sh
npx vsa check
npx vsa dev --api http://127.0.0.1:7001
```

打开 [http://localhost:5173/admin/suppliers](http://localhost:5173/admin/suppliers)：左侧出现“供应商”菜单，列表有筛选、排序和分页。`--api` 让开发服务把 `/api/` 下的请求转发给接口服务，页面与接口同源，凭证不需要跨域。

```sh
npx vue-tsc --noEmit
npx vsa build
npx vsa preview --api http://127.0.0.1:7001 --port 4173
```

`vue-tsc --noEmit` 做类型检查（`package.json` 里已经写成 `npm run typecheck`）；`build` 先执行与 `check` 相同的检查，有定义错误时不会产出文件；`preview` 在本机预览 `dist/` 里的生产产物。

到这里只实现了 `list`，所以页面是只读的：没有新建和编辑，名称也不能点进详情。接下来：

- 写全模型：字段类型、五个场景、动作、视图与项目覆盖，见[模型](model.md)。
- 实现 `getOne`、`create`、`update`、`remove` 与业务动作，见[数据提供器](data-provider.md)。
- 接入登录、权限与工作区，见[身份与权限](auth.md)。
- 换成自己的后端，见[接入已有后端](backend.md)；同时开发 Node 服务，见[可选服务端](server.md)。

## 目录约定

框架按固定位置识别文件，不扫描目录之外的内容，也不生成清单。

```text
supplier-admin/
├── package.json
├── tsconfig.json
├── vendor/                       本地 tgz（注册表发布后不需要）
├── config/
│   ├── config.default.ts         应用配置，前后端都会读取
│   └── config.<env>.ts           某个环境的服务端配置，只在 Node 侧读取
├── model/
│   └── <资源>/
│       ├── model.ts              资源：主键、字段、菜单、动作
│       ├── view/<名称>.ts        视图：同一资源的列与动作子集
│       └── project/<项目>.ts     项目覆盖：渠道或租户的差异
├── app/
│   ├── main.ts                   接线入口，只写一次
│   ├── session.ts                会话来源（宿主职责，可选）
│   ├── api/<提供器>.ts           数据提供器，文件名即模型里的 provider
│   ├── lib/                      接口映射的辅助代码，不会被当成数据提供器
│   ├── pages/<键>.vue            自定义页面，文件名即模型里的 page
│   ├── widgets/                  自定义控件（业务自己组织）
│   ├── panels/                   动作面板与详情侧列（业务自己组织）
│   │   ── 以下仅在同时开发 Node 服务时出现 ──
│   ├── middleware.ts             全局中间件顺序
│   ├── middleware/<名称>.ts      中间件
│   ├── extend/<名称>.ts          可释放的扩展，例如数据库连接
│   ├── service/<名称>.ts         服务
│   ├── controller/<名称>.ts      控制器
│   ├── router-schema/<名称>.ts   写接口的校验规则
│   └── router/<名称>.ts          路由
└── dist/                         vsa build 的产物
```

| 约定 | 规则 |
| --- | --- |
| 资源、视图、项目覆盖的位置 | `model/<资源>/model.ts`、`model/<资源>/view/<名称>.ts`、`model/<资源>/project/<项目>.ts`；名称用小写字母、数字与连字符，其他位置会报 `VSA_E_MODEL_FILE` |
| 数据提供器的位置 | `app/api/<键>.ts`，默认导出带 `list` 方法的对象 |
| 自定义页面的位置 | `app/pages/<键>.vue`，只收这一层；子目录里的组件由页面自己引入 |
| 配置文件 | `config/config.default.ts` 只能写前端也认识的键；服务端专用的键放进 `config.<env>.ts` 或 `createAdminServer({ config })` |
| 不要写 `index.html` 与 `vite.config.*` | 页面模板与 Vite 配置由 `vsa` 生成；存在 `index.html` 时命令会报错 |

## vsa 命令

安装框架后 `node_modules/.bin/vsa` 可用，通常通过 `npm run` 或 `npx vsa` 执行。命令启动前会检查所需的可选依赖，缺少时一次列出全部缺口和安装命令，不会进入 Vite。

| 命令 | 作用 |
| --- | --- |
| `vsa check` | 合并配置、收集模型与数据提供器并编译；把每个项目覆盖都编译一遍。有错误时逐条给出错误码、文件、字段路径与修复建议，并以非零状态退出 |
| `vsa dev` | 启动开发服务。模型、配置、数据提供器和自定义页面增删改后重新检查并在终端报告；默认端口 5173 |
| `vsa build` | 先做与 `check` 相同的检查，再生成生产产物到 `dist/` |
| `vsa preview` | 在本机预览 `dist/`，需要先 `build` |
| `vsa --help` | 显示帮助 |

| 选项 | 适用命令 | 说明 |
| --- | --- | --- |
| `--port <端口>` | `dev`、`preview` | 指定端口；端口被占用时直接失败，不自动换端口 |
| `--host` | `dev`、`preview` | 监听所有网卡 |
| `--root <目录>` | 全部 | 业务项目根目录，默认当前目录 |
| `--api <地址>` | `dev`、`preview` | 把 `apiBase` 下的请求转发到独立的接口服务，例如 `--api http://127.0.0.1:7001`。`apiBase` 已经是完整地址时不能再用它 |

示例：

```sh
npx vsa check
npx vsa dev --port 5180 --api http://127.0.0.1:7001
npx vsa build
npx vsa preview --port 4173 --api http://127.0.0.1:7001
npx vsa check --root ../another-admin
```

## 常见情况

| 现象 | 处理 |
| --- | --- |
| `[vsa] 找不到 …/app/main.ts` | `dev` 与 `build` 要求存在接线入口 `app/main.ts` |
| `没有找到任何资源模型` | `model/<资源>/model.ts` 不存在，或没有默认导出 `defineResource(...)` |
| `找不到数据提供器 "supplier"` | 新建 `app/api/supplier.ts`，文件名与模型的 `provider` 一致 |
| `项目根目录存在 index.html` | 删除它，标题与语言在 `config/config.default.ts` 里设置 |
| `vsa dev` 看不到样式 | 确认入口引入了 `@lh199.123/vue-schema-admin/style.css` |
| 浏览器显示“后台没有启动：发现 N 处定义错误” | 模型、配置或入口的接线有错误。模型与配置的问题 `vsa check` 也会报告；控件与面板没有注册只在页面里报告（`VSA_E_CONTROL_NOT_FOUND`、`VSA_E_PANEL_NOT_FOUND`）。修正后自动恢复 |

更多问题见[常见问题](faq.md)。
