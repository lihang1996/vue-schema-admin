# Elpis

模型驱动的后台管理框架。把一个业务对象的字段写成一份配置，框架据此生成搜索栏、列表、新增、编辑和详情页面；相似的系统之间用继承复用配置，只写不同的部分。

- 前端：Vue 3、Element Plus、Pinia、Vue Router，用 Vite 开发和打包
- 服务端：Koa，按目录约定自动加载路由、控制器、服务和中间件

完整的业务项目见 [vue-schema-admin-demo](https://github.com/lihang1996/vue-schema-admin-demo)：一个管理京东、淘宝、拼多多三家店铺的运营后台。

## 解决什么问题

后台系统里大部分页面是增删改查。同一个「售价」字段，搜索、列表、新增、编辑、详情各写一遍，改一次要动五个地方。Elpis 把它收成一处：

```js
price: {
  type: 'number',
  label: '售价',
  minimum: 0.01,
  tableOption: { width: 100, align: 'right', comType: 'amount' },
  createFormOption: { comType: 'inputNumber', precision: 2 },
  editFormOption: { comType: 'inputNumber', precision: 2 },
  detailPanelOption: { comType: 'amount' },
}
```

写了哪个 `xxxOption`，字段就出现在哪个地方。配置覆盖不到的页面和控件，直接写 Vue 组件接进来。

## 快速开始

需要 Node.js 20.19 以上（20.x）或 22.12 以上。

```bash
npm install @lh199.123/elpis
```

业务项目只需要两个入口文件：

```js
// serve.js —— 启动 Koa 服务
const { serverStart } = require('@lh199.123/elpis')
serverStart({ name: '运营后台', homePage: '/view/dashboard/schema?proj_key=shop&key=product' })
```

```js
// build.js —— 前端：local 启动开发服务，prod 打包
const { frontendBuild } = require('@lh199.123/elpis')
frontendBuild(process.argv[2] || 'local')
```

本地开发时两个都要启动，页面从 Koa 的地址打开：

```bash
node build.js local
```

```bash
NODE_ENV=local node serve.js
```

访问 `http://localhost:8080`。改动页面代码会热更新。端口用环境变量 `PORT` 修改。

## 目录约定

```text
├── app
│   ├── controller        控制器，继承 Controller.Bass
│   ├── service           服务，继承 Service.Bass
│   ├── router            接口路由
│   ├── router-schema     接口参数校验（JSON Schema）
│   ├── middleware        自定义中间件
│   ├── middleware.js     注册全局中间件
│   ├── pages             业务页面与扩展组件
│   ├── public            静态文件，打包结果在 public/dist
│   └── vite.config.js    可选，覆盖默认的 Vite 配置
├── config                config.default.js 加 config.{local,beta,prod}.js
└── model                 模型
```

文件名里的短横线会转成驼峰，`app/controller/order-item.js` 对应 `app.controller.orderItem`。运行环境由 `NODE_ENV` 决定：`local`、`beta`、`production`。

## 模型

```text
model
└── business
    ├── model.js          通用模型
    └── project
        ├── jd.js         继承 model.js，只写自己的差异
        └── taobao.js
```

项目与通用模型按 `key` 合并：`key` 相同则覆盖，没有则新增，其余保留。`rowButtons`、`enumList`、`required` 这类没有 `key` 的数组不逐项合并，项目里写了就整个替换。

### 菜单

| 配置 | 页面内容 |
| --- | --- |
| `menuType: 'group'` | 分组，子菜单写在 `subMenu` |
| `moduleType: 'schema'` | 由 `schemaConfig` 生成的增删改查页面 |
| `moduleType: 'custom'` | 自己写的页面，`customConfig.path` 是路由地址 |
| `moduleType: 'iframe'` | 嵌入 `iframeConfig.path` 指向的网页 |
| `moduleType: 'sider'` | 带侧边栏，子菜单写在 `siderConfig.menu` |

### schemaConfig

```js
{
  api: '/api/proj/product',   // 见下方「接口约定」
  schema: {
    type: 'object',
    properties: {
      product_name: {
        type: 'string',
        label: '商品标题',
        maxLength: 60,
        tableOption: { 'min-width': 260 },     // 列表，其余参数传给 el-table-column
        searchOption: { comType: 'input' },    // 搜索栏
        createFormOption: { comType: 'input' },
        editFormOption: { comType: 'input' },
        detailPanelOption: {},
      },
    },
    required: ['product_name'],
  },
  tableConfig: {
    headerButtons: [
      { label: '新增商品', type: 'primary', eventKey: 'showComponent', eventOption: { comName: 'createForm' } },
    ],
    rowButtons: [
      { label: '编辑', type: 'primary', eventKey: 'showComponent', eventOption: { comName: 'editForm' } },
      { label: '删除', type: 'danger', eventKey: 'remove', eventOption: { params: { product_id: 'schema::product_id' } } },
    ],
  },
  componentConfig: {
    createForm: { title: '新增商品', saveBtnText: '保存' },
    editForm: { mainKey: 'product_id', title: '编辑商品', saveBtnText: '保存' },
    detailPanel: { mainKey: 'product_id', title: '商品详情' },
  },
}
```

| 位置 | 可用的 `comType` |
| --- | --- |
| `searchOption` | `input`、`select`、`dynamicSelect`、`dateRange` |
| `createFormOption` / `editFormOption` | `input`、`inputNumber`、`select` |
| `tableOption` / `detailPanelOption` | 不写为文字，`tag` 状态标签，`amount` 金额 |

- `enumList: [{ label, value, type }]` 是选项列表。在列表和详情里会把值换成文字，`type` 是标签颜色。
- `visibleWhen: { field, value, operator }` 控制搜索字段、表单字段和行按钮何时显示。`operator` 默认 `eq`，可选 `ne`、`gt`、`gte`、`lt`、`lte`、`in`。例如只有待发货的订单显示「发货」：`visibleWhen: { field: 'status', value: 'paid' }`。
- 表单联动也用它：类型选了「折扣」才要填折扣，写 `createFormOption: { comType: 'inputNumber', visibleWhen: { field: 'type', value: 'discount' } }`。没显示的字段不校验，也不提交；接口那边要按类型判断必填。`field` 只能是同一个表单里的字段。
- 地址栏参数与搜索字段同名时会带入搜索栏，`&status=paid` 打开就是待发货列表；点「重置」回到配置里的默认条件。

### 配置校验

配置写错时会直接说明错在哪里，不用对着缺了一块的页面猜。

- **启动时**检查菜单、字段、按钮的写法，有错就停止启动：

  ```text
  Error: 模型配置有误，请修改后重新启动

  model/business/schemas/order.js
    菜单 order 的字段 status：不认识 searchOptoin，是不是想写 searchOption？
  ```

- **打开页面时**检查搜索控件、表单控件和弹窗有没有注册，错误显示在页面顶部。

传给 Element Plus 的参数和你自己加的配置项不检查。

### 接口约定

`api` 写 `/api/proj/product` 时，页面会请求：

| 操作 | 请求 |
| --- | --- |
| 列表 | `GET /api/proj/product/list?page=1&size=20` |
| 详情 | `GET /api/proj/product?product_id=…` |
| 新增 | `POST /api/proj/product` |
| 编辑 | `PUT /api/proj/product` |
| 删除 | `DELETE /api/proj/product` |

`/api/proj/` 下的请求会带上当前项目，控制器里用 `ctx.projKey` 读取。返回值用 `this.success(ctx, data, metadata)` 和 `this.fail(ctx, message, code)`，列表的总数放在 `metadata.total`。

## 扩展

| 要扩展的内容 | 文件（位于业务项目的 `app/pages`） |
| --- | --- |
| 新页面 | `<页面>/entry.<页面>.js`，访问地址 `/view/<页面>` |
| 后台里的自定义页面 | `dashboard/router.js` |
| 列表页的弹窗、抽屉 | `dashboard/complex-view/schema-view/components/component-config.js` |
| 表单控件 | `widgets/schema-form/form-item-config.js` |
| 搜索控件 | `widgets/schema-search-bar/search-item-config.js` |

自己写的表单控件要当 `visibleWhen` 的条件时，值变了发一个事件：`emit('change', { key: schemaKey, value })`。

页面里可以直接 `import` 框架自带的 `vue`、`element-plus`、`pinia`、`vue-router`，不用重复安装。框架内置的模块用别名引用，如 `$elpisCurl`（请求）、`$elpisHeaderContainer`（页头布局）。

## 主题

默认浅色，`serverStart({ theme: 'dark' })` 切换为深色。颜色、圆角、间距都是 CSS 变量，定义在 [custom.css](app/pages/asserts/custom.css)，业务项目覆盖同名变量即可。

## 安全说明

`apiSignVerify` 中间件校验的签名由前端生成，密钥在页面代码里可见，只能挡住误调用，不能代替登录。上线前请在业务中间件里接入自己的登录和权限校验，前端用 `$elpisCommon/auth-token.js` 的 `setAuthToken` 保存登录凭证，请求会自动带上 `Authorization`。

## 从 webpack 版本升级

- `app/webpack.config.js` 不再读取，改为 `app/vite.config.js`，写法同 Vite 配置文件。
- `app/pages` 里的代码使用 ES 模块，把 `module.exports`、`require` 改成 `export default`、`import`。
- 模型、接口和页面目录不用改。

## 参与开发

```bash
npm install
```

```bash
npm run lint
```

```bash
npm test
```

## 许可证

[MIT](LICENSE)
