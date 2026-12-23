# 常见问题

[返回 README](../README.md) · [快速开始](getting-started.md) · [API 速查](api.md)

## 安装与启动

**`vsa` 命令找不到**
确认 `package.json` 的 `dependencies` 里有 `@lh199.123/vue-schema-admin`，并已执行 `npm install`。用 `npx vsa --help` 检查；`npm run dev` 依赖 `package.json` 的 `scripts` 里有 `"dev": "vsa dev"`。

**`vsa` 提示“缺少 N 个依赖”**
命令启动前会检查所需的可选依赖，并打印安装命令，照着执行即可。例如只有根入口或服务端入口的项目没有被装上 Vite，第一次运行 `vsa dev` 时会提示安装 `vite`、`@vitejs/plugin-vue`，以及页面入口需要的 `vue`、`vue-router`、`element-plus`。不要用 `--legacy-peer-deps` 或 `--force` 绕过。

**`npm ci` 在另一台机器上失败，提示找不到 tgz**
本地安装方式下，`package.json` 用相对路径 `file:./vendor/…tgz` 引用安装包。把 `vendor/` 目录连同 `package-lock.json` 一起提交，另一台机器执行 `npm ci` 就能还原。框架发布到注册表后，把依赖改成版本号即可。

**两份 tgz 的版本号相同，怎么区分**
版本号相同不代表内容相同。用 `shasum -a 256 <文件>` 核对摘要，并与交付方给出的值比对；替换安装包后重新执行 `npm install` 并提交锁文件。

**启动服务端时提示“当前 Node 不能直接加载 TypeScript 文件”**
服务端默认用 Node 原生方式加载 `.ts` 文件，需要 Node 默认开启类型剥离（22.18 起、24）。包的 `engines` 声明为 `^22.18.0 || >=24.0.0`，就是这个原因。入口文件本身就是 `.ts` 时，这个提示来自 Node（`Unknown file extension ".ts"`，指向入口文件），因为还没进入框架；入口是 `.mjs`、`.js` 或用 `tsx` 启动时，提示来自框架的加载器。处理方式相同：换用受支持的 Node；或者给 `createAdminServer` 传入 `importModule`，用 `tsx`、`jiti` 等加载器。

**`vsa dev` 提示端口被占用**
用 `--port` 指定其他端口。端口被占用时命令直接失败，不会自动换端口。

**`vsa dev` 提示项目根目录存在 `index.html`**
页面模板由框架提供，删除项目里的 `index.html`。标题与语言在 `config/config.default.ts` 里设置。

**浏览器里页面是空白或没有样式**
入口 `app/main.ts` 里要引入样式：`import '@lh199.123/vue-schema-admin/style.css'`。

**部署在子路径后刷新页面 404**
`base` 要与部署路径一致（例如 `/admin/`），并让静态服务器把该路径下的未知地址回退到 `index.html`。`vsa build` 的产物在 `dist/`，部署路径会在构建完成时打印。

## 类型检查

**`Property 'glob' does not exist on type 'ImportMeta'`**
`tsconfig.json` 的 `compilerOptions.types` 里加上 `"vite/client"`。

**Element Plus 的组件类型在类型检查时报错**
框架与示例使用 TypeScript 5.9。TypeScript 6 下 Element Plus 的组件属性类型推导会失败，先固定到 5.9。

**Vue Router 4.6.5 在 `skipLibCheck: false` 与 `exactOptionalPropertyTypes` 下报 `TS2430`**
这是 Vue Router 自身声明文件的问题，与框架无关。按示例的 `tsconfig.json` 设置 `skipLibCheck: true`，或使用 Vue Router 4.5.1。

**纯服务端项目要不要安装 Vue 的类型**
不需要。服务端入口的类型只按结构描述 Fastify，不引用 `vue`、`vue-router`、`element-plus` 或 `fastify` 的类型声明。

## 页面与数据

**列表只读，没有“新建”和“编辑”**
数据提供器只实现了 `list`。实现 `getOne` 与 `update` 才有编辑，实现 `create` 才有新建；在模型里显式声明了 `create` 或 `edit` 时以声明为准，还需要对应的能力。

**点击名称进不了详情**
详情页需要数据提供器的 `getOne`。

**按钮出现了，但当前用户看不到**
菜单、字段与动作都可以声明能力键。会话里的 `abilities` 没有对应键时该项被隐藏；没有传入 `session` 时不做裁剪。直接打开无权的地址会显示所需的能力。

**金额显示不对，或者保存时提示超精度**
金额字段在接口里是最小单位的整数，`4990` 表示 `¥49.90`；`scale` 是小数位数。用户输入超出精度时会报错，不会自动截断。

**时间差了几个小时**
`datetime` 字段的值是带时区偏移的 ISO 字符串，显示与日期筛选按配置的 `timeZone` 换算。日期筛选交给提供器的是业务时区下的左闭右开区间。

**编辑时提示“这条记录已被他人修改”**
这是版本冲突。打开编辑时读到的版本随保存带回后端，后端发现不一致返回 `409` 或 `412`。框架会重新读取最新记录并逐字段对比，保留草稿，可以选择“基于版本 N 保存”。

**保存后提示“操作结果尚未确认”**
写入在超时或断网时结果未知，框架不会自动重放。用 `ctx.operation`（请求头 `x-operation-id`）向后端核实：已生效就按结果结束，没有记录再用同一个标识提交。后端应保证相同标识只生效一次。

**连续切换下拉选项后显示了过期的候选**
`source: 'provider'` 的字段按依赖值加载候选，旧请求会被取消或丢弃。如果仍然出现，检查提供器的 `options` 是否把 `signal` 传给了请求。

**想让列表某一列显示进度条或自定义内容**
默认列表目前不支持定制单元格，按字段类型显示文本、标签或金额。需要特殊展示时写一个自定义页面（`page` + `app/pages/<键>.vue`），见[自定义与主题](customization.md#自定义页面)。

**筛选条件出现在了地址栏里**
默认条件下筛选、排序与页码写进地址栏，前进后退可以恢复。手机号、姓名这类敏感条件在字段上声明 `filter: { sensitive: true }`，只保存在页面内存里。

## 嵌入与多实例

**浏览器提示 `VSA_E_CONTROL_NOT_FOUND` 或 `VSA_E_PANEL_NOT_FOUND`，但 `vsa check` 说没有错误**
控件与面板在入口 `app/main.ts` 里注册，`vsa check` 不加载入口，所以只在页面启动时报告。按诊断页的提示在 `createAdminApp({ controls })` 或 `{ panels }` 中注册即可。

**嵌入后提示 `VSA_E_MODEL_FILE`**
`models` 的键要按 `model/<资源>/model.ts` 的约定书写。宿主项目里用 `import.meta.glob` 得到的键是宿主的路径，不符合约定；改用手写的对象，见[嵌入已有 Vue 系统](embed.md)。

**提示 `urlKey "…" 已被实例 … 使用`**
上一个实例没有释放。在路由组件的 `onBeforeUnmount` 里调用 `dispose()`。

**一个页面能放两个管理页吗**
可以。给每个实例传不同的 `urlKey`，它们只渲染内容区，各自的路由状态存进 `vsa.<键>` 参数，互不干扰。同页只能有一个不传 `urlKey`、占用地址路径的实例。

**嵌入后宿主的样式变了**
框架样式只作用于 `.vsa-app`，不改 `html`、`body` 与 `:root`。如果宿主自己引入了 Element Plus 的完整样式，那是宿主的样式在生效；框架只引入表格与滚动条两份组件样式。

## 升级

**如何升级框架版本**
替换 `vendor/` 里的 tgz（或改 `package.json` 里的版本号），执行 `npm install`，然后运行 `vsa check`、类型检查与 `vsa build`，提交新的锁文件。定义有变化时，`vsa check` 会指出文件与字段位置。

**替换了同名的 tgz，`npm install` 之后运行的还是旧代码**
版本号与 `file:` 路径都没变时，npm 认为依赖没有变化，不会重新读取文件；删掉 `node_modules` 再 `npm install` 也会按锁文件里的旧 integrity 从缓存还原旧包。两种做法任选其一：换一个文件名并更新 `package.json`；或者保持文件名，执行 `npm install ./vendor/<文件名>`（`npm update @lh199.123/vue-schema-admin` 同样有效），让锁文件的 integrity 随包更新。之后提交锁文件，别人执行 `npm ci` 才不会报 integrity 不匹配。
