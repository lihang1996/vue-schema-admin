# T7.5 原候选验收记录（历史）

> 本文仅记录 alpha.1 当时的执行结果，原放行意见已撤回。独立复核发现了跨区派发、断网重提等缺陷。当前结论以[修复复测](recheck.md)为准。

- 日期：2026-12-22
- 执行环境：macOS 27.2.0（arm64）；Node 24.14.0（另用 20.20.2、22.15.0、22.18.0、22.24.0、24.24.0 做兼容矩阵）；pnpm 10.33.0（框架）、npm 11.9.0、pnpm 12.4.1（Demo 的 pnpm 路径）；Chrome 159.0.8154.113
- 被验收的包：`@lh199.123/vue-schema-admin@0.1.0-alpha.1`，文件 `lh199.123-vue-schema-admin-0.1.0-alpha.1.tgz`，202074 字节，103 个文件，SHA-256 `b8238ea01b3dcc1ca794b054cd89ae69ef4b31b35765d7f6f30facb4609c1347`
- 代码基线：框架仓库分支 `stage-7-demo`，HEAD `d418622`，T7.3～T7.5 的改动全部未提交；Demo 仓库分支 `main`，HEAD `91cb382`，T7.3～T7.5 的改动全部未提交
- 证据位置：框架 `docs/phase-7/`（日志、接入复核目录、截图）与 Demo `docs/t7.5-final/`（日志、截图、脚本）。下文提到的日志都是本次执行产生的，没有引用历史报告代替

本报告里的“通过”只表示列出的命令或检查在本次执行中得到了预期的结果；“未验证”表示没有实际执行，不以静态检查推断。

## 1. 项目总体完成度

| 维度 | 结论 | 依据 |
| --- | --- | --- |
| 功能范围 | 阶段 0～7 的计划内容全部实现，没有删减首版范围 | [开发计划](../development-plan.md) T7.0～T7.5 均有完成记录；9 项首版不做的用例（C05、P06、N05、N07、N08、N13～N16）按计划登记为后续 |
| 首版 45 项验收 | 45 项全部通过，都有本次执行的证据 | 第 8 节 |
| 独立消费 | 从仓库外、只用 tgz 与公开文档，两种接入场景都能走通 | 接入复核 336 项（第 12 节） |
| 工程质量 | 类型检查、lint、237 项测试、构建、打包全部通过 | 第 9 节 |
| 文档 | 10 份公开文档 + README，当时做了命令文本匹配和示例集成测试，未覆盖逐条操作 | 接入复核“文档与关键命令”18 项 |
| 发布准备 | 包内容干净；发布前的阻碍是没有提交的代码和待定的版本号 | 第 13、19 节 |

总体判断：**当时建议发布的判断已撤回**；正式版前还需要补齐第 19 节列出的验证（见结论 C）。

## 2. 全部阶段的实际完成状态

| 阶段 | 内容 | 状态 | 记录 |
| --- | --- | --- | --- |
| 0 | 阅读旧项目，确定边界与约束 | 已完成 | `reference/` 只读，不再使用 |
| 1 | UI 设计与原型 | 已完成 | T1.x |
| 2 | 单包内核与首次独立消费 | 已完成 | T2.x |
| 3 | 模型编译、场景投影、项目覆盖 | 已完成 | T3.x |
| 4 | 前端运行时与工作区 | 已完成 | T4.x |
| 5 | 组件与交互 | 已完成 | T5.x |
| 6 | 默认后台与可选服务端 | 已完成 | T6.x |
| 7.0 | 详情页 | 已完成 | 开发计划 T7.0 |
| 7.1 | 独立安装（E1～E4） | 已完成 | 开发计划 T7.1 |
| 7.2 | 零售 Demo（K07、K08） | 已完成 | 开发计划 T7.2 |
| 7.3 | CRM Demo（N01～N04） | 已完成 | 开发计划 T7.3 |
| 7.4 | 接入复核与文档重写 | 已完成 | [接入复核记录](../t7.4-access.md) |
| 7.5 | 全量回归与最终验收 | 已完成 | 本报告 |

## 3. 项目最终架构

```
业务项目
├── model/<资源>/model.ts          字段定义（defineResource）
├── config/config.default.ts       前端配置
├── app/
│   ├── main.ts                    createAdminApp(...)
│   ├── api/<资源>.ts              数据提供器（list / getOne / create / update / remove）
│   └── pages/                     自定义页面（可选）
└── 服务端目录（可选）             controller / service / router-schema / middleware

@lh199.123/vue-schema-admin（一个包，五个入口）
├── .            根入口：compileModel、defineResource 等，零运行时依赖
├── ./pages      createAdminApp、createQueryClient、内置页面与控件（Element Plus 在运行时由宿主提供）
├── ./server     可选服务端装配（Fastify 由宿主传入）
├── ./style.css  样式，限定在实例根节点内
└── bin/vsa      命令行：check / dev / build / preview

包内分层：core（编译与规则，纯函数）→ model（Node 侧加载）→ server（装配与校验）
          → app/pages（页面、控件、身份与工作区）→ build（Vite 配置与命令行）
```

依赖边界由 `verify:consumers`（E1 纯核心、E4 纯服务端、E2 无 Fastify 的前端）和接入复核 N03（三个入口各自独立安装、运行时探测）证明：没有选用的入口不会把 Vue、Element Plus 或 Node 依赖带进使用方。

## 4. 项目完整目录树

```
vue-schema-admin/
├── app/pages/            68 个文件  页面、控件、身份与工作区、样式
├── core/                 16 个文件   编译、场景、规则、项目覆盖、诊断
├── model/                1           Node 侧加载器（原生 import 与自定义加载器）
├── server/               8           装配、校验、错误体、loader
├── build/  bin/          3 + 1       Vite 配置、命令行
├── scripts/              13          打包、消费矩阵、接入复核、基准
├── test/                 57          单元、组件、集成、服务端、消费方夹具
├── docs/                 公开文档 10 份 + 设计 3 份 + 计划与交接 + 各阶段记录
├── index.ts  package.json  tsconfig*.json  eslint.config.js  vitest.config.ts
└── artifacts/            打包产物与报告（不提交）

vue-schema-admin-demo/
├── 零售后台：app/ model/ config/ public/ server/ shared/ scripts/ serve.ts test/
├── crm/                  模拟 CRM 宿主（嵌入场景）与验收脚本
├── vendor/               使用的 tgz（-t75）
└── docs/                 t7.1～t7.5 各阶段证据、截图
```

## 5. 本次（T7.5）修改的文件

**框架仓库**（未提交；相对 HEAD 共 54 个修改、21 个未跟踪项）

- Node 兼容：`package.json`（`engines` 收紧为 `^22.18.0 || >=24.0.0`，补 `keywords`、`homepage`、`bugs`、`repository`）、`model/index.ts`（加载器合并，新增 `TypeScriptLoadError`、`createNativeImporter`、`canImportTypeScript`）、`server/loader/files.ts`、`test/server/load-model.test.ts`、`test/server/server.test.ts`
- lint：`eslint.config.js`（`docs/**` 移出检查范围，规则未改，原型文件保留）
- 页面：`app/pages/common/context.ts`（共享的 `findResource`、`findProvider`、`providerContext`）、新增 `resource-view/read-one.ts`、`record-text.ts`、`use-drawer-guard.ts`；`resource-view.vue`（切区前确认草稿、页签键盘与 tabpanel）、`edit-drawer.vue`、`detail-view.vue`、`panel-dialog.vue`、`page-host.vue`、`use-admin-page.ts`、`use-panel.ts`、`use-list.ts`、`use-actions.ts`、`write.ts`；死代码清理涉及 `history.ts`、`query.ts`、`request.ts`、`route-query.ts`、`controls/registry.ts`、`overlay/overlay-panel.vue`、`schema-form/schema-form.vue`；`app/pages/index.ts` 与 `controls/contract.ts`（类型导出与注释）
- core：`access.ts`、`compile.ts`、`config.ts`、`entries.ts`、`form.ts`、`prepare.ts`、`project.ts`、`query.ts`、`rules.ts`、`scene.ts`、`time.ts`、`validate.ts`（模块内私有符号不再导出，`validateForm` 删除，`index.ts` 同步）
- 工具链：`build/config.ts`（删除只有测试在用的 `outDir`）、`bin/vsa.mjs`（选项写在命令前面时能识别命令）、`scripts/access/*.mjs`、`scripts/verify-access.mjs`、`test/consumers/retail/pnpm-workspace.yaml`
- 测试：`test/pages/components.test.ts`（+3）、`test/pages/detail.test.ts`（+2）、`test/core/rules.test.ts`、`test/build/config.test.ts`
- 文档：`README.md`、`docs/{getting-started,server,faq,api,customization}.md`（Node 要求、Vue Router 范围、tgz 升级说明、删除的导出）、`docs/development-plan.md`、`docs/handover.md`

**Demo 仓库**（未提交）

- `crm/package.json`（验收先构建）、`crm/src/{host.ts,Host.vue,Directory.vue}`（删除只写不读的缓存）
- `app/controller/product.ts`、`app/router-schema/product-adjust.ts`、`server/faults.ts`（使用 `OPERATION_HEADER`）、`server/faults.ts`（生产环境拒绝故障注入）、`server/json-file.ts`、`app/service/product.ts`（注释如实）、`app/lib/api.ts`、`public/login.html`（校验登录响应）、`tsconfig.json`
- 测试：新增 `test/server/faults.test.ts`，`test/ui/entry.test.ts`（登录页约定一致性）
- `vendor/`（换成 `-t75`，`-t74` 移入 `docs/t7.5-final/baseline/`）、两个锁文件、`README.md`、`docs/t7.5-final/`

T7.3、T7.4 留下的未提交改动（`docs/api.md` 等公开文档、`scripts/access/`、`crm/` 等）仍然保留，需要与本次改动一起提交。

## 6. 架构审查结论

按任务要求的 14 个方面逐项审查（四份只读审查报告，逐条核实后才采纳）。没有 P0；三个 P1 已修复并各有回归测试；其余为 P2/P3。

| 级别 | 问题 | 处理 |
| --- | --- | --- |
| P1 | 切换工作区时 `session.guard()` 从未被页面接入：抽屉里有未保存的更改，切区会直接丢掉草稿 | 新增 `useDrawerGuard`，把路由守卫与会话守卫接到同一个确认上；组件测试“切换工作区前先确认未保存的更改” |
| P1 | 列表页的视图页签只能用鼠标点：页签不在 Tab 顺序里，方向键无效，页签与内容区没有关联 | roving tabindex、方向键与 Home/End、`aria-controls` 与 `tabpanel`；组件测试“视图页签可以用键盘切换” |
| P1 | `pnpm lint` 报 25 个错误，全部来自未跟踪的 `docs/prototypes/`（阶段 1 的静态原型） | `docs/**` 移出 lint 范围（文档目录只有文档与原型），规则一条未关，原型文件保留；全仓 lint 通过 |
| P2 | `engines.node` 是 `>=20.19.0`，但可选服务端在 22.18 之前不能加载 `.ts` | `engines` 收紧为 `^22.18.0 \|\| >=24.0.0`；Node 侧加载器合并到 `model/index.ts`，给出指向 Node 版本与 `importModule` 的说明（第 14 节矩阵） |
| P2 | `build/config.ts` 的 `outDir` 选项只有测试在用；`vsa --root <目录> check` 把目录当成命令 | 删除选项；命令识别跳过 `--port`、`--root`、`--api` 的值 |
| P2 | CRM 的 `npm test` 测的是旧构建产物 | 改为先构建再验收 |
| P2 | 同版本号、不同内容的 tgz 已有五份；同名替换后 `npm install` 不会更新 | 文档写明换文件名或显式安装路径（见第 12 节 N09）；版本号待定（第 19 节） |
| P2 | 大量改动未提交（框架 54 个修改 + 21 个未跟踪项，Demo 12 + 7） | 只报告，不提交（第 16 节） |
| P3 | 页面侧重复组装 `ProviderContext`、重复查找资源与提供器、重复校验 `getOne` 结果 | 抽到 `common/context.ts` 与 `read-one.ts`；五个组件改为复用 |
| P3 | core 里 20 多个只在本模块使用的符号被导出；`validateForm` 没有使用者 | 不再导出 / 删除；`docs/api.md` 同步 |
| P3 | 死代码：`dismissOnScrim`、`cleared`、`writePage`、`ListState`、`ActionsState`、`leafNames`、`BUILTIN_CONTROLS` 等 | 删除 |
| P3 | Demo：`OPERATION_HEADER` 常量没人用、`isRecord` 多余导出、CRM 只写不读的 `cache`、登录页重复的常量与未校验的响应、故障注入没有生产守卫、陈旧的 `tsconfig` include、无构建产物时测试静默通过、注释与实现不符 | 全部处理；登录页约定与故障注入守卫各有测试 |
| P3 | `applyProject`、`compileModel` 函数偏长 | 不动：按“避免未经评审的大规模重写”的要求留待后续 |

没有发现：循环依赖（`eslint` 的 import 规则与构建均通过）、不必要的运行时依赖（运行时零依赖，可选 peer 五个）、业务耦合（包内没有 Demo 业务代码，第 13 节审计）、Elpis 约定残留（`reference/` 未被引用）。

## 7. 代码质量审查结论

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm typecheck`（core、node、pages 三份 tsconfig，`vue-tsc`） | 0 错误 | `docs/phase-7/framework-checks.log` |
| `pnpm lint`（全仓） | 通过，退出码 0 | 同上 |
| `pnpm test` | 22 个文件 237 项通过 | 同上 |
| `pnpm build` | 8 个导出目标全部存在 | 同上 |
| 声明文件 | 87 个 `.d.ts` 随包发布；公开类型 `SessionState`、`SessionStatus`、`UseQuery`、`SessionStore` 从 `./pages` 导出 | `docs/phase-7/package-audit.log` |
| 重复与死代码 | 见第 6 节；没有遗留的未使用导出 | lint 的 `no-unused-vars` |
| 循环依赖 | 没有 | 构建无循环依赖告警 |

## 8. 首版 45 项验收结果

编号按[技术设计 第 17 章](../technical-design.md#s17)。41 项必过 + E01～E04 共 45 项，本次全部执行。9 项首版不做的用例（C05、P06、N05、N07、N08、N13～N16）不计入 45 项，状态仍是“后续”。

“源码”列给出对应的测试或脚本；“证据”列是本次运行的日志，均在框架 `docs/phase-7/` 或 Demo `docs/t7.5-final/` 下。除特别说明外，步骤是“运行列出的测试或脚本”，预期是“全部断言通过”，实际与预期一致。

| 编号 | 验收目标 | 源码 / 脚本 | 环境 | 证据 | 结论 |
| --- | --- | --- | --- | --- | --- |
| C01 | 多项目以任意文件顺序编译结果一致，基础定义不被修改 | `test/core/project.test.ts` | vitest | framework-checks.log | 通过 |
| C02 | 视图引用未知字段时定位到列位置并给出候选 | `test/core/scene.test.ts`、`compile.test.ts` | vitest | 同上 | 通过 |
| C03 | 字段联动成环时输出环路路径 | `test/core/scene.test.ts` | vitest | 同上 | 通过 |
| C04 | 资源页替换为自定义页后不加载默认页，在途查询被取消 | `test/pages/shell.test.ts`；接入复核自定义页 | vitest、浏览器 | 同上；access.log | 通过 |
| F01 | 零、false、空数组原样提交，未修改的字段省略 | `test/core/form-query.test.ts`、`test/pages/components.test.ts` | vitest | 同上 | 通过 |
| F02 | 名称只在新增必填；全部错误一起显示 | 同上 | vitest | 同上 | 通过 |
| F03 | 连续切换省份只显示最终的城市候选 | `components.test.ts` | vitest | 同上 | 通过 |
| F04 | 冲突只列出双方都改过的字段，可基于新版本重建 | `form-query.test.ts`、`components.test.ts` | vitest | 同上 | 通过 |
| F05 | 保存成功但列表刷新失败，重试只读列表 | `components.test.ts` | vitest | 同上 | 通过 |
| D01 | 页码协议与 offset/limit 协议 | `components.test.ts` | vitest | 同上 | 通过 |
| D02 | 第 3 页只剩一条，删除后回到第 2 页 | `components.test.ts` | vitest | 同上 | 通过 |
| D03 | 只有游标的接口不虚构总页数 | `components.test.ts` | vitest | 同上 | 通过 |
| D04 | 204 也给出回执 | `components.test.ts`、`request.test.ts` | vitest | 同上 | 通过 |
| D05 | 批量 10 项失败 2 项，只重试 2 项 | `components.test.ts` | vitest | 同上 | 通过 |
| A01 | 切换工作区后旧工作区的迟到响应不显示 | `session.test.ts`、`runtime.test.ts`、`query-contract.test.ts`；K08 浏览器“切区华南” | vitest、浏览器 | 同上；browser.log | 通过 |
| A02 | 换账号后同一编号从空状态开始 | `session.test.ts`、`detail.test.ts`、`query-contract.test.ts`；CRM“换号隔离” | vitest、浏览器 | 同上；crm-verify.log | 通过 |
| A03 | 失去改价权限后旧草稿里的售价不会被提交 | `test/core/access.test.ts` | vitest | 同上 | 通过 |
| A04 | 无权深链接显示拒绝页且不请求数据 | `runtime.test.ts` | vitest | 同上 | 通过 |
| A05 | 并发过期只续期一次；非幂等写入不重放 | `request.test.ts` | vitest | 同上 | 通过 |
| P01 | 嵌入页卸载后宿主路由、主题、弹层不受影响 | `shell.test.ts`、`components.test.ts`（N12）；CRM“unmount” | vitest、浏览器 | 同上；crm-verify.log | 通过 |
| P02 | 只用根入口时不引入页面、UI 库、Node 依赖 | `verify:consumers` E1；接入复核 N03 | 临时项目 | consumers.log；access.log | 通过 |
| P03 | 已有 Vue 项目不装 Fastify 也能检查、构建、运行 | E2；接入复核场景 A、C；CRM 断言 `node_modules/fastify` 不存在 | 临时项目、浏览器 | 同上；crm-verify.log | 通过 |
| P04 | Node 宿主不引入 DOM、Vue、样式 | E4；接入复核场景 B 运行时探测 | 临时项目 | 同上 | 通过 |
| P05 | 空目录用真实 tgz 安装并构建 | E1、E2、E4；接入复核三个场景 | 临时项目 | 同上 | 通过 |
| N01 | 已有 CRM 只引用逻辑层，保留自己的界面与依赖版本 | CRM `npm test`（43 行、无 pages chunk；Element Plus 2.11.7、Vue Router 4.5.1） | 浏览器 | crm-verify.log | 通过 |
| N02 | 纯前端项目装有 Fastify 4 也能构建 | `verify:consumers` N02 | 临时项目 | consumers.log | 通过 |
| N03 | 三个入口独立安装、类型与运行时各自可用 | 接入复核 N03 | 临时项目 | access.log | 通过 |
| N04 | 缺 UI 配套库可定位，补齐后只有一份 Vue | `verify:consumers` E03、N04 | 临时项目 | consumers.log | 通过 |
| N06 | 同页两个列表的同名筛选、前进后退各自独立 | `runtime.test.ts` | vitest | framework-checks.log | 通过 |
| N09 | 清洁安装与从上一版 tgz 升级两条路径 | `docs/t7.5-final/upgrade.mjs`（Demo） | 临时项目 | upgrade.log | 通过（见下） |
| N10 | npm 与 pnpm 构建产物逐文件一致 | `verify:consumers` N10、E2 pnpm | 临时项目 | consumers.log | 通过 |
| N11 | 非根路径部署，深链接与刷新可用 | K04/N11；Demo `check:isolation`；K08 浏览器脚本 | 临时项目、浏览器 | consumers.log；retail-checks.log；browser.log | 通过 |
| N12 | 宿主有主题、弹层、拦截器时反复挂载不残留 | `components.test.ts`、`runtime.test.ts`（30 次） | vitest | framework-checks.log | 通过 |
| K01 | 空白项目只加模型与提供器就出现菜单、筛选、列表、表单 | `shell.test.ts`；接入复核场景 A | vitest、浏览器 | 同上；access.log | 通过 |
| K02 | 工作目录、重复键、坏模块、缺可选目录 | `test/server/server.test.ts` | vitest | framework-checks.log | 通过 |
| K03 | 项目覆盖的继承、改名、追加、移动、移除、禁止项 | `project.test.ts` | vitest | 同上 | 通过 |
| K04 | 增删页面热更新不重复注册；`/admin/` 深链接 | `verify:consumers` K04 | 临时项目 | consumers.log | 通过 |
| K05 | 取消、并发过期、204、断网在默认与宿主客户端下一致 | `request.test.ts`、`query-contract.test.ts` | vitest | framework-checks.log | 通过 |
| K06 | 业务目录接好控制器、服务、校验、中间件 | `server.test.ts`；接入复核场景 B 28 项 HTTP 契约 | vitest、真实 HTTP | 同上；access.log | 通过 |
| K07 | 空仓库安装、样式加载、与源码隔离、锁文件与 tgz 一致 | Demo `docs/t7.2-k08/clean-room.sh`（`sandbox-exec` 禁止读取工作区）；`check:isolation` 17 项 | 净室副本 | clean-room.log；retail-checks.log | 通过 |
| K08 | 库存调整 12→9、版本 7→8、幂等、冲突、权限、工作区、门槛 15/10、断网核实、重启持久化 | Demo 44 项测试；`browser.cjs` 六段浏览器脚本 | 净室副本、Chrome | clean-room.log；browser.log；screenshots/ | 通过 |
| E01 | 纯服务端环境不装前端依赖 | `verify:consumers` E4 | 临时项目 | consumers.log | 通过 |
| E02 | 纯前端环境不装 Fastify，类型与构建可用 | `verify:consumers` E2（npm、pnpm） | 临时项目 | consumers.log | 通过 |
| E03 | 缺少 element-plus 时给出补齐说明，补齐后可用 | `verify:consumers` E03、N04 | 临时项目 | consumers.log | 通过 |
| E04 | optional peer 不被强制安装 | `verify:consumers` E1、E2、E4 | 临时项目 | consumers.log | 通过 |

**N09 的细节**（`upgrade.log`，43 项全部通过）：

- 从 T7.1 原包（`4631a89d…`）和 T7.4 候选包（`ec6490c9…`）分别升级到本次的包：换文件名后只执行 `npm install`，已安装的 103 个文件与包逐文件一致，没有旧文件残留，锁文件的 integrity 更新，`vsa check` 与 `vsa build` 通过。
- 文件名不变、只替换内容：只执行 `npm install` 时已安装内容仍是旧包，锁文件的 integrity 不变。这是 npm 对 `file:` 依赖的已知行为，不是框架缺陷；补救办法已实测：`npm install ./vendor/<文件名>` 或 `npm update @lh199.123/vue-schema-admin` 能刷新，删掉 `node_modules` 再 `npm install` 不能（npm 按锁文件里的旧 integrity 从缓存还原）。已写进 README、快速开始与常见问题。
- pnpm 12.4.1 安装零售 Demo：顶层依赖只有清单里的五个包，已安装内容与包逐文件一致（pnpm 在包目录下多出的 `node_modules/.bin` 命令 shim 不算包内容），`check`、`typecheck`、`build`、`test`（44 项）通过。
- Vite 7.3.8（可选依赖声明支持 7 与 8，此前只测过 8）：`vsa check` 与 `vsa build` 通过。

**E5 独立 Demo**：零售 Demo 在净室副本里从空 `node_modules` 用 `npm ci` 安装并全部通过（K07）；CRM Demo 在仓库外的副本里 `npm ci` 后通过。两者都以 `/admin/` 非根路径运行。

## 9. 自动化测试统计

| 范围 | 数量 | 说明 |
| --- | --- | --- |
| 框架 `pnpm test` | 22 个文件，237 项 | core 16 个文件、pages 8 个、server 3 个、build 1 个（按目录合并计数）；全部通过，无跳过 |
| 其中 T7.5 新增 | 5 项 | 切区前确认草稿、页签键盘与 tabpanel、金额区间可访问名称、详情页编辑文案、`getOne` 形状错误；Node 不能加载 `.ts` 的 3 项（含 `canImportTypeScript`） |
| 消费方矩阵 `verify:consumers` | 9 个环境 | E1、E4、E2 npm、E2 pnpm、N10、K04/N11、N02、E03、N04 |
| Demo 零售 `npm test` | 4 个文件，44 项 | T7.5 新增 3 项（故障注入开关 2 项、登录页约定 1 项）；构建产物存在时样式表断言才执行，否则标记为跳过 |
| Demo CRM `npm test` | 5 组 | 先构建，再用 Chrome 与 HTTP 验收 |
| 升级 / pnpm / Vite 7 | 43 项 | `upgrade.mjs` |

这些数量只说明自动化覆盖面，不代替第 8 节的 45 项验收；两者的对应关系见第 8 节。

## 10. 浏览器测试统计

| 范围 | 数量 | 浏览器断言 / 截图 | 证据 |
| --- | --- | --- | --- |
| 接入复核 `verify:access` | 336 项 | 文档与关键命令 18；场景 A 137（其中对接本地接口 42 项浏览器断言）；场景 B 97（28 项 HTTP 契约 + 42 项浏览器断言，含旧版 Node 四项）；场景 C 嵌入 21；N03 三个入口 14。截图 12 张 | `access.log`、`access/access-report.json`、`access/screenshots/` |
| K08 浏览器脚本 | 6 段 | 正常提交、版本冲突、切区、门槛与越权与幂等、并发、断网核实与重启；截图 3 张 | Demo `browser.log`、`screenshots/` |
| CRM 验收 | 5 组 | N01 独立目录、分页筛选与转移审批、前导零与过期与换号隔离、卸载恢复与迟到响应、脱敏与只读 | Demo `crm-verify.log` |
| UI/UX | 32 组布局 + 8 项键盘焦点 | 三种宽度 × 明暗 × 列表/筛选/详情/调整/编辑；1440 另含校验错误 | Demo `ui-ux.log`、`ui/ui-report.json`、`ui/` 32 张 |
| 交互性能 | 60 次采样 | 首次绘制、筛选查询、打开抽屉各 20 次 | Demo `perf.json` |

所有浏览器测试都用本机 Chrome 的无头模式；没有用 Safari、Firefox 或真实移动设备。

## 11. 真实页面截图

均来自独立 Demo 的生产构建（`vsa build` + `vsa preview`），在最终包上生成；演示数据是虚构的零售商品与客户，没有真实账号、令牌或个人信息。

| 场景 | 文件 |
| --- | --- |
| README 用图：列表、详情、编辑、调整库存、暗色、CRM 嵌入、手机宽度 | 框架 `docs/images/`（Demo `docs/images/` 同步，另含暗色与负责人控件两张） |
| 接入复核：从零开始、补齐依赖、诊断页、本地接口联调、全栈、嵌入 CRM、暗色、窄屏、非根路径、冲突、新建 | 框架 `docs/phase-7/access/screenshots/` |
| UI/UX：1440 / 768 / 390 × 明暗 | Demo `docs/t7.5-final/ui/`，文件名如 `list-768-dark.png`、`edit-errors-1440-light.png` |
| K08：结果未知、核实、已核实 | Demo `docs/t7.5-final/screenshots/` |

人工复核：逐张看了 768 与 390 的列表、1440 明暗的详情、编辑抽屉、校验错误、手机宽度的调整对话框，没有遮挡、错位或横向溢出，与[界面规范](../ui-design.md)一致。自动检查对 32 组截图逐组判断：文档横向溢出 0 px、越过视口右边界的元素 0 个、缺少可访问名称的按钮 / 链接 / 输入框 0 个；页面没有报错。设计令牌在两种主题下生效（1440 浅色 `--vsa-bg` 为 `#f6f4ef`，暗色为 `#161412`）。

UI/UX 没有发现需要修复的问题，因此没有“修复前 / 修复后”的对比截图；「工作簿」风格的设计没有改动。

## 12. npm 与 pnpm 独立消费验证（含 E1～E5）

| 验证 | 结果 | 证据 |
| --- | --- | --- |
| 只用 tgz 与公开文档，从仓库外接入（场景 A 从零、场景 B 全栈、场景 C 嵌入已有 CRM） | 336 项通过（见第 10 节）。临时项目在 `sandbox-exec` 下运行，禁止读取工作区；模型与配置文件按文档示例原样提取 | `access.log` |
| npm 与 pnpm 各自安装并构建，产物逐文件一致 | 通过 | `consumers.log` |
| pnpm 安装零售 Demo | 通过（见第 8 节 N09） | Demo `upgrade.log` |
| 非根路径部署（`/admin/`）与深链接刷新 | 通过 | `consumers.log`、`browser.log` |
| 从上一版 tgz 原地升级 | 通过；同名替换的 npm 行为与补救办法已验证并写入文档 | Demo `upgrade.log` |
| 独立 Demo 在净室安装 | 通过（K07、E5） | Demo `clean-room.log`、`crm-verify.log` |

接入复核过程中修正了复核脚本的一处断言：文档的启动命令是 `node serve.ts`，在 22.18 之前的 Node 上报错来自 Node 本身（`ERR_UNKNOWN_FILE_EXTENSION`，指向入口文件），还没进入框架；框架的说明只在入口是 `.mjs`、`.js` 或用 `tsx` 启动时出现。现在两条路径都验证，`docs/server.md` 与常见问题写明了区别。

## 13. 最终 tgz：文件名、版本、摘要与内容审计

| 项 | 值 |
| --- | --- |
| 文件 | `lh199.123-vue-schema-admin-0.1.0-alpha.1.tgz`（Demo 内保存为 `vendor/…-t75.tgz`） |
| 版本 | `0.1.0-alpha.1`（没有改动） |
| 大小 / 文件数 | 202074 字节，103 个文件 |
| SHA-256 | `b8238ea01b3dcc1ca794b054cd89ae69ef4b31b35765d7f6f30facb4609c1347` |
| 产物位置 | 框架 `artifacts/`，Demo `vendor/`（两处摘要相同） |
| 历史包 | T7.1 `4631a89d…`（Demo `docs/t7.1-k07/baseline/`）、K08 `96235a35…` 与 CRM `510bd0cf…`（Demo `docs/t7.4-access/baseline/`）、T7.4 `ec6490c9…`（Demo `docs/t7.5-final/baseline/`）全部保留 |

`pnpm pack` 重新打包与这份包逐字节一致；`npm pack` 只有 `package.json` 的键顺序与压缩字节不同，文件内容逐个相同。

**内容审计**（`package-audit.log`、`publish-dry-run.log`）：

- 文件全部在 `files` 白名单内：`dist/`（入口、分块、样式、87 个声明文件、两份字体许可证）、`bin/vsa.mjs`、`README.md`、`LICENSE`、`package.json`。没有测试、文档、脚本、源码目录。
- 扫描本机路径、密钥与令牌模式、演示账号与口令、Demo 业务名词（商品编号、客户、组织名称）、`reference/`：均无命中。命中的 `P-1001` 与 `Bearer ` 只出现在公开类型的注释示例里。
- 元数据齐全：名称、版本、描述、`MIT`、关键词、主页、问题地址、仓库地址、`engines`、`exports` 五个入口、`bin`、可选 peer 五个、`sideEffects` 只含 CSS。
- `npm publish --dry-run`：预发布版本必须带 `--tag`，否则 npm 直接拒绝（“You must specify a tag using --tag when publishing a prerelease version”）；`npm publish --dry-run --tag alpha` 列出 103 个文件、201.3 kB，退出码 0。**没有执行真实发布。**
- 包内 README 有 29 处指向 `docs/` 的相对链接，只在 GitHub 仓库里有效（npm 页面会按 `repository` 地址改写相对链接）。

## 14. 依赖兼容性矩阵

| 维度 | 实测 | 结果 |
| --- | --- | --- |
| Node（`node-matrix.log`） | 20.20.2、22.15.0、22.18.0、22.24.0、24.14.0、24.24.0 × 根入口 / 服务端入口 / `vsa check` + `build` | 24 次执行：根入口与 `vsa` 六个版本全部通过；服务端入口在 20.20.2 与 22.15.0 失败，给出“当前 Node 不能直接加载 TypeScript 文件”与两条出路；22.18.0 起通过。与 `engines`（`^22.18.0 \|\| >=24.0.0`）一致 |
| Vite | 8.4.3（全部场景）、7.3.8（`vsa check`、`vsa build`） | 通过。7 的 `dev` / `preview` 没有测 |
| Vue | 3.5.47 | 通过 |
| Vue Router | 4.6.5（零售、接入复核）、4.5.1（CRM） | 运行通过。类型：4.4.5、4.5.0、4.5.1 在 `exactOptionalPropertyTypes` + `skipLibCheck: false` 下通过；4.6.0、4.6.5 报 `TS2430`，错误在 Vue Router 自己的声明文件里（`EXPERIMENTAL_ResolverRecord_Group`），上游 4.x 最新版仍未修复。按示例 `tsconfig`（`skipLibCheck: true`）全部通过；需要 `skipLibCheck: false` 的项目固定到 4.5.x。没有关闭任何类型检查，CRM 保持 `skipLibCheck: false` 并通过 |
| Element Plus | 2.14.9（零售、接入复核）、2.11.7（CRM） | 通过 |
| Fastify | 5.12.9（服务端、Demo）、4.x（N02 纯前端项目里装有 Fastify 4） | 通过。服务端入口只支持 Fastify 5（peer 由宿主传入，N02 验证的是前端构建不受影响） |
| 包管理器 | npm 11.9.0、pnpm 10.33.0（框架、消费矩阵）、pnpm 12.4.1（Demo） | 通过 |

## 15. 已修复的问题（T7.5）

1. 切换工作区丢弃未保存的草稿（P1）。
2. 视图页签不能用键盘操作、与内容区没有关联（P1）。
3. `pnpm lint` 因未跟踪的原型文件失败（P1，规则未关、文件未删）。
4. Node 要求与实际不符：`engines` 偏宽，服务端在旧版 Node 上报难懂的 `Unknown file extension`（P2）。
5. 页面侧重复逻辑与死代码；core 多余导出；`validateForm` 无使用者（P3）。
6. `vsa --root <目录> check` 把目录当成命令；`outDir` 配置只有测试在用（P2）。
7. Demo：CRM 验收测旧产物、登录页不校验响应、故障注入没有生产守卫、只写不读的缓存、常量未使用、注释与实现不符、无构建产物时测试静默通过（P2/P3）。
8. 文档：Node 要求、Vue Router 范围、同名 tgz 替换、`engines`、删除的导出与控制契约说明。
9. 复核脚本：旧版 Node 的断言、未使用的辅助函数、写死的包名。

每项修复都有回归测试或被复核脚本覆盖（第 9、10 节）。

## 16. P0～P3 遗留问题

| 级别 | 问题 | 说明 |
| --- | --- | --- |
| P0 | 无 | — |
| P1 | 两个仓库的改动都没有提交 | 框架 54 个修改 + 21 个未跟踪项，Demo 12 + 7。`scripts/access/`、`pnpm-workspace.yaml`、Demo 的 `crm/` 与 `vendor/` 换包必须一起提交，否则复现不了本报告的结果。提交需要你的授权，本次没有执行任何 Git 写操作 |
| P1 | 版本号待定 | 五份内容不同的包都叫 `0.1.0-alpha.1`。发布前应换一个新的版本号（例如 `0.1.0-alpha.2` 或 `0.1.0`），并同步 Demo 与文档 |
| P2 | `applyProject`、`compileModel` 偏长 | 按要求没有做大规模重写，留待后续评审 |
| P2 | 768 宽度下表格的操作列固定在右侧，中间可滚动区域只剩一列可见 | 符合现行界面规范（首列与操作列固定），但是否收窄操作列属于设计决定，没有擅自改动 |
| P3 | 包内 README 的 `docs/` 相对链接只在 GitHub 有效 | npm 页面会改写；也可以发布一份精简的 README，需要你决定 |
| P3 | 首版不做的 9 项（C05、P06、N05、N07、N08、N13～N16） | 按计划登记在技术设计第 18 章 |

## 17. 当前已知限制与未验证项

**产品限制**（已写进 README 与常见问题）

- Node 22.18 之前不能用可选服务端的默认加载器（可传 `importModule`）。
- Vue Router 4.6.0 及以上在 `skipLibCheck: false` + `exactOptionalPropertyTypes` 下有上游声明错误。
- 本地 tgz 升级要换文件名或显式安装路径。
- 可选服务端只支持 Fastify 5。

**未验证**（没有执行，不以静态检查推断通过）

- 读屏软件的实际朗读（VoiceOver、NVDA）：可访问性树快照（`ui/aria-snapshot-list.yml`）与键盘路径只作为辅助证据。
- Safari、Firefox、真实移动设备。
- Windows 与 Linux；CI 环境。
- 大数据量（最多 43 条记录）、多用户并发与压力、长时间运行的内存。
- Vite 7 的 `dev` / `preview`；`@vitejs/plugin-vue` 6 以外的版本；npm 10；pnpm 10 安装 Demo。
- Demo 的 JSON 文件存储只适合演示，没有并发写入与事务保证。

## 18. 本地完整启动方式

框架开发（框架目录）：

```sh
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm pack:tgz                                   # 产出 artifacts/*.tgz
pnpm verify:consumers                           # E1～E4、N10、K04/N11、N02
pnpm verify:access --node22 ~/.nvm/versions/node/v22.15.0/bin   # 接入复核
node docs/phase-7/node-matrix.mjs --tgz artifacts/<包名>.tgz --node <bin 目录> ...
```

零售 Demo（Demo 目录，`.nvmrc` 指定 Node 24）：

```sh
npm ci && npm run check && npm run build
npm run data:reset        # 仅在服务停止时；会重置演示数据
npm run server            # 接口服务，读取 .env
npm run preview           # 打开 http://localhost:4173/admin/，账号 supervisor / operator，口令 demo
npm test && npm run check:isolation
```

CRM 宿主（`crm/`）：`npm ci && npm test`（先构建再验收）。

## 19. 是否具备发布 Beta 版本的条件

**原判断已撤回，以下为当时检查范围。** 条件与证据：

| 条件 | 状态 |
| --- | --- |
| 首版 45 项验收全部通过 | 是（第 8 节） |
| 类型、lint、测试、构建通过 | 是（第 7 节） |
| 从仓库外用 tgz 与公开文档可接入 | 是，336 项（第 10、12 节） |
| 包内容干净、元数据齐全 | 是（第 13 节） |
| 依赖范围与实测一致 | 是（第 14 节） |
| 两个业务场景回归通过 | 是（第 8 节 K08、N01） |
| 文档与代码一致 | 是（接入复核 18 项；lint 的文档范围已说明） |

原报告只列出提交与版本号，后续复核发现遗漏的代码缺陷。详见[修复与复测](recheck.md)。

## 20. 是否具备发布正式版本的条件

**历史判断，已被复核取代。** 架构审查没有 P0；三个 P1 是代码问题且已修复；剩下两个 P1 是流程问题（提交、版本号），不是缺陷。

**结论 C：正式版前还需要补充的验证。**

1. 读屏软件实测（macOS VoiceOver、Windows NVDA）。
2. Safari 与 Firefox；真实移动设备的触摸与软键盘。
3. Windows 与 Linux 上跑一遍 `verify:consumers` 与 `verify:access`（路径、`sandbox-exec` 只在 macOS 上可用，需要为其他系统提供等价隔离）。
4. 大数据量（千行以上列表、长流水）与并发写入下的行为。
5. Vite 7 的 `dev` / `preview`，或把 peer 范围收紧到实测过的版本。
6. 首版不做的 9 项用例（C05、P06、N05、N07、N08、N13～N16）按第 18 章的排期完成。
7. 版本号策略：多份同版本号的 tgz 需要在发布前收敛成一个。

---

相关记录：[接入复核（T7.4）](../t7.4-access.md) · [开发计划](../development-plan.md) · [交接记录](../handover.md) · [技术设计](../technical-design.md)
