# T7.4 / T7.5 独立复核修复与复测

**2026-12-22 本地验收通过。** 两个 P0、四个 P1 已修复。按[技术设计第 17 章](../technical-design.md#s17)逐项核对了 41 个必过业务用例和 4 个工程用例。9 项后移范围不计入。未提交、未推送、未发布 npm。

## 候选包与范围

- 单包 `@lh199.123/vue-schema-admin@0.1.0-alpha.2`，MIT，lihang1996。框架的 `artifacts/` 和 Demo 的 `vendor/` 共用文件 `lh199.123-vue-schema-admin-0.1.0-alpha.2.tgz`，202954 字节、104 个文件。
- SHA-256 为 `d4a619b93e876b8ef2168d6abbb77d6bb6aaae9d534684fd276c3662d3c9abb8`。从冻结锁文件再次打包逐字节一致。以此摘要识别最终包，排除同版本的中间构建。旧的 t75 包移至 Demo 的 `docs/t7.5-final/baseline/`，仅用于升级回归。
- macOS arm64、Apple M2、Node 24.14.0、npm 11.9.0、pnpm 10.33.0（Demo 另测 12.4.1）、无头 Chrome 159.0.8154.113。使用本地依赖缓存和临时数据。框架 d418622、Demo 91cb382 均含本地修改。
- 按修复前快照比对[框架改动](recheck/vue-schema-admin.txt)与[业务改动](recheck/vue-schema-admin-demo.txt)。另新增本报告、`docs/phase-7/recheck/` 和 Demo 的 `docs/recheck/` 证据目录。下列日志已替换本机路径。旧报告仅保留历史情况。

## 问题和实测结果

| 编号 | 实现与复测 |
| --- | --- |
| P0-1 | `use-actions.ts` 在确认、出队、回写时校验会话、资源和权限。10 项中阻塞首批 4 项，切区、换号、撤权、卸载各跑一次。均只有原 4 项发往华东，新范围收到 0 项，迟到失败不显示。旧编辑成功回执也不会刷新新账号。已发请求仍可能在原范围落库。 |
| P0-2 | `edit-drawer.vue` 保存提交差异并按新记录重建草稿。版本 7 改名时断网，其他人把库存从 12 改为 19，版本变为 8。再次提交只有名称，库存保留 19。同字段改动需显式确认。当前值不同不能证明原操作失败。 |
| P1-1 | 标题、编辑抽屉、行按钮、操作提示使用可读字段，受限时退回主键。侧栏与动作面板的 `usePanel().record` 过滤隐藏字段。无读取权限时标题为 `00123`，DOM 和面板均无受限名称。后端仍须独立授权与裁剪。 |
| P1-2 | 未知写入逐条保留原操作号。两项未知再次执行不增加请求。混合成功、明确失败、超时、断网时仅明确失败项可重试。当前页单项核实后才可解除限制，跨页回执与幂等仍由业务服务保存。 |
| P1-3 | 嵌入宿主在路由切换和主动换号前调用 `session.confirmLeave()`。Chrome 后退、菜单跳转、主动换号时取消均保留 a2，确认放弃退出且无 PATCH。正常保存只发一次并进入审批，返回恢复筛选与页码。 |
| P1-4 | 构建时为相对声明引用生成可解析的 JS 路径。根入口及服务端入口严格 NodeNext、Bundler 检查通过，页面入口单独验证 Bundler 和 CSS。恢复公开 `validateForm` 并验证类型和运行时调用。 |

回归测试见 [components.test.ts](../../test/pages/components.test.ts)、[detail.test.ts](../../test/pages/detail.test.ts)、[rules.test.ts](../../test/core/rules.test.ts) 和 [entries.mjs](../../scripts/access/entries.mjs)。Demo 的 `crm/verify.mjs` 验证真实宿主路由。

## 文档与测试工具

- 快速开始用 `mkdir -p` 创建嵌套目录，脚本从空目录实跑。改名为 `fw` 后按实际仓库位置读取模型示例，错误样本用 finally 恢复，沙箱探针确认文件存在且访问确实被拒绝。
- 公开文档校验了 140 个链接与锚点、62 个文件示例，并核对 16 条关键命令或参数与执行记录。注册表安装待发布后才能验证。
- 修正阶段 0～7、根入口和页面入口的导出说明。补列 N04，E01 对应纯服务端，E04 对应可选 peer。统一两个 Demo 的包路径、锁文件与升级说明。

## 执行与证据

| 目录和命令 | 结果 |
| --- | --- |
| 框架 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm pack:tgz`、`npm pack --dry-run --ignore-scripts --json` | [独立重建](recheck/frozen.log)和[清单](recheck/npm-pack.json)通过。8 个导出目标存在。[打包](recheck/pack.log)与[审计](recheck/audit.log)包含路径、常见凭证模式、可选依赖、gzip 体积和四处安装逐文件核对。npm 预演只比较文件清单 |
| 框架 `pnpm lint && pnpm typecheck && pnpm test` | [22 个测试文件，249 项通过](recheck/framework.log)，含新增回归和恢复的公开接口检查 |
| 框架 `pnpm verify:consumers` | [9 组通过](recheck/consumer.log)，含 npm / pnpm 构建一致、缺依赖诊断与热更新 |
| 改名副本 `node scripts/verify-access.mjs --out <新目录> --node22 <22.15.0 的 bin 目录>` | [342 项通过](recheck/access.log)，覆盖从零搭建、Fastify、嵌入 CRM、三个入口。另在净室 Demo 复跑[原严格类型检查及兼容函数](recheck/types.log) |
| 框架 `node docs/phase-7/node-matrix.mjs --tgz <包> --out <文件> --node <bin>`，重复传入六个版本 | [24 次执行](recheck/node.log)。22.18.0、22.24.0、24.14.0、24.24.0 全通过。20.20.2、22.15.0 在声明范围外，默认服务端各出现一次预期的 TS 加载失败，根入口和前端可用 |
| 零售 `npm run check && npm run typecheck && npm run build && npm test && npm run check:isolation`、`bash docs/t7.2-k08/clean-room.sh` | [本地](recheck/demo.log)与[沙箱 npm ci](recheck/clean.log)各 44 项测试、17 项隔离检查通过，重复执行只计一次 |
| CRM `npm ci --strict-peer-deps`、`npm test`、`node entries.mjs` | [独立副本](recheck/clean-crm.log)、[宿主](recheck/crm.log)、[独立入口](recheck/entries.log)通过，CRM 为本地模拟系统 |
| Demo `node docs/t7.5-final/upgrade.mjs --docs <框架文档> --tgz <包> --out <位置>` | [65 项通过](recheck/upgrade.log)。T7.1、T7.4、T7.5 分别测试改名与同路径覆盖。清单和路径不变时 npm 可能沿用旧缓存，显式按路径安装才刷新。另测 pnpm 安装和 Vite 7.3.8 构建 |
| Demo `NODE_PATH=<CRM 的 node_modules> node <副本>/browser.cjs`、`node docs/t7.5-final/ui-ux.mjs --tools crm --out <目录>` | [库存](recheck/browser.log)和[32 组明暗布局、8 项键盘与焦点](recheck/ui.log)通过。检查了 1440、768、390 宽度的截图，未发现明显裁切。未实测读屏软件朗读 |

零售 P-1001 从 12 / v7 减少 3 后为 9 / v8。低库存计数在门槛 15 时保持 1，门槛 10 时 0 → 1。相同操作号并发和重放只入账一次，旧版本返回 409，不同操作号并发得到 201 和 409。五次未授权调用均为 403，华南同编号仍是 60 / v3。主动丢弃响应产生预期的 `socket hang up`。核实和重启后为 1 次 POST、1 条流水、库存 9、版本 8。

[商品列表](recheck/list.png) · [CRM 离开确认](recheck/crm-back.png) · [断网待核实](recheck/unknown.png) · [核实后库存](recheck/verified.png)

## 性能与未验证范围

- `node scripts/bench-compile.mjs --runs 50`，100 字段预热后 [基础与覆盖 P95 为 0.559 / 0.591 ms](recheck/bench.json)。
- Demo `node crm/perf.mjs`，使用同一 tgz 创建临时生产构建。1920 × 1080，本地提供器，确认 50 行、12 个业务列，首次列表调用 1 次。预热 3 轮后各 20 次，从 DOM 点击到目标状态就绪后两帧。按最近秩统计，[展开筛选、选择单行、打开表单 P95 为 37 / 60 / 42 ms](recheck/wide.json)。
- 另运行 `node docs/t7.5-final/perf.mjs --tools crm --out <文件>`，保留[8 条零售数据的本机 HTTP 基线](recheck/retail-perf.json)，两种样本单独统计。性能未设放行阈值。
- 未执行 VoiceOver / NVDA 朗读、Safari / Firefox、真机、Windows / Linux、企业 SSO、大规模压测和 Vite 7 开发与预览。页面严格声明使用 Vue Router 4.5.1，4.6.5 的构建结果不代表该组合的全部第三方声明通过严格检查。无线上发布或注册表消费结论。

## 首版验收索引

以下按技术设计原编号列出要求与本轮证据。框架测试、浏览器和工程断言存在交叉覆盖，不能把各表数量相加。

| 编号 | 预期行为 | 本轮通过证据 |
| --- | --- | --- |
| C01 | 两个项目基于同一基础资源分别覆盖列，反序编译结果一致 | [framework](recheck/framework.log) |
| C02 | 视图引用未知字段，返回列位置与候选 | [framework](recheck/framework.log) |
| C03 | 字段联动成环，编译期识别并输出环路 | [framework](recheck/framework.log) |
| C04 | 资源页替换为自定义页，不残留旧查询与写入 | [framework](recheck/framework.log) · [access](recheck/access.log) |
| F01 | 零、`false`、空、空数组保存后含义保持 | [framework](recheck/framework.log) |
| F02 | 名称只在新增必填，列表打开不强制填写 | [framework](recheck/framework.log) |
| F03 | 连续切换省份，只显示最终候选 | [framework](recheck/framework.log) |
| F04 | 同记录两个编辑会话，后者冲突并保留草稿 | [framework](recheck/framework.log) |
| F05 | 保存成功但列表读取失败，重试只读 | [framework](recheck/framework.log) |
| D01 | 两种协议、43 条记录、每页 20，均显示 3 页 | [framework](recheck/framework.log) |
| D02 | 第 3 页仅一条，删除后回第 2 页，最多一次补查 | [framework](recheck/framework.log) |
| D03 | 仅游标接口，无虚构总页数 | [framework](recheck/framework.log) |
| D04 | 204 空响应，返回有效回执 | [framework](recheck/framework.log) |
| D05 | 批量 10 项失败 2 项，可单独重试 | [framework](recheck/framework.log) |
| A01 | 切到 B 后 A 的迟到响应不显示 | [framework](recheck/framework.log) · [browser](recheck/browser.log) |
| A02 | 换账号后同资源同 ID 不闪现旧内容 | [framework](recheck/framework.log) · [crm](recheck/crm.log) |
| A03 | 失去改价权限后旧草稿不能提交受限字段 | [framework](recheck/framework.log) |
| A04 | 无权深链接，页面与接口均拒绝 | [framework](recheck/framework.log) |
| A05 | 并发 401 只续期一次，非幂等写入不重放 | [framework](recheck/framework.log) |
| P01 | 嵌入页卸载后宿主路由、主题、弹层不受影响 | [framework](recheck/framework.log) · [crm](recheck/crm.log) |
| P02 | 只用根入口，无需 Vue / UI / Node 依赖 | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
| P03 | 已有 Vue 项目未装 Fastify，正常构建与运行 | [consumer](recheck/consumer.log) · [access](recheck/access.log) · [crm](recheck/crm.log) |
| P04 | 仅 Node 宿主，不依赖 DOM、Vue、样式 | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
| P05 | 真实 tgz 从空目录安装并构建 | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
| N01 | 既有 CRM 只引用逻辑层，保留自己的 UI 版本 | [crm](recheck/crm.log) · [clean-crm](recheck/clean-crm.log) |
| N02 | 纯前端项目已有不兼容的 Fastify，无需调整 | [consumer](recheck/consumer.log) |
| N03 | 不安装未选入口依赖，各入口类型与 JS 独立解析 | [access](recheck/access.log) · [types](recheck/types.log) · [entries](recheck/entries.log) |
| N04 | 缺少所选 UI 配套库，报错可定位，补齐后只加载一份 Vue | [consumer](recheck/consumer.log) |
| N06 | 同页两列表同名筛选，前进后退各自恢复 | [framework](recheck/framework.log) |
| N09 | 全新安装与从上一阶段 tgz 升级两条路径 | [clean](recheck/clean.log) · [upgrade](recheck/upgrade.log) |
| N10 | 同一包在 npm 与 pnpm 独立环境安装 | [consumer](recheck/consumer.log) |
| N11 | 非根路径部署，刷新深链接可用 | [consumer](recheck/consumer.log) · [demo](recheck/demo.log) · [browser](recheck/browser.log) |
| N12 | 有主题、弹层、拦截器的宿主中反复挂载 | [framework](recheck/framework.log) |
| K01 | 空白项目只加模型与接口，自动出现菜单、筛选、列表、表单 | [framework](recheck/framework.log) · [access](recheck/access.log) |
| K02 | 切换工作目录启动、重复键、坏模块、缺失可选目录 | [framework](recheck/framework.log) |
| K03 | 交换加载顺序，继承、改名、追加、移动、移除、越权覆盖 | [framework](recheck/framework.log) |
| K04 | Vite 新增再删除页面，热更新不重复注册，`/admin/` 深链接可用 | [consumer](recheck/consumer.log) |
| K05 | 默认与宿主客户端下的取消、并发过期、204、断网 | [framework](recheck/framework.log) |
| K06 | 业务目录装配控制器、服务、校验与中间件 | [framework](recheck/framework.log) · [access](recheck/access.log) |
| K07 | 空仓库安装、加载样式、断开源码、检查锁文件与 tgz | [clean](recheck/clean.log) · [audit](recheck/audit.log) |
| K08 | Demo 真实 HTTP 并发扣减、重放、断网、重启、切区 | [clean](recheck/clean.log) · [browser](recheck/browser.log) |
| E01 | 纯服务端消费者安装后，依赖树中无 vue、element-plus、vue-router | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
| E02 | 纯前端消费者安装后，依赖树中无 fastify、无服务端入口类型 | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
| E03 | 缺少 `element-plus` 时，错误信息指明入口与包名，补齐后运行 | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
| E04 | npm 7+ 自动安装行为下，optional peer 不被强制安装 | [consumer](recheck/consumer.log) · [access](recheck/access.log) |
