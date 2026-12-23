# Vue Schema Admin 开发交接

**2026-12-22 · T7.5 后续 UI 修复通过本地验收。** 当前包为 `0.1.0-alpha.3`，SHA-256 为 `caf13ea4ebfdda9dff11fca2a592daf4c3de14aad8fd5ba68268ea51f2ab6329`。零售和 CRM 共用这个包。见[UI 验收](phase-7/ui-review.md)与[上一轮独立复核](phase-7/recheck.md)。未提交、未推送、未发布。

维护入口见[协作规范](../AGENTS.md)和[开发计划](development-plan.md#stage7)。框架使用 pnpm 锁文件，Demo 与 CRM 各自使用 npm 锁文件。升级时同时更新两个业务清单、锁文件及摘要。alpha.2 已移至 Demo 的 `docs/ui-review/baseline/`，旧 t75 包在 Demo 的 `docs/t7.5-final/baseline/`。

## T7.1 接手时的历史基线

| 范围 | 已核实的状态 |
| --- | --- |
| 框架 | `vue-schema-admin/`，分支 `stage-7-demo`，代码基线 `8e5d098`，包版本 `0.1.0-alpha.1`。阶段 0～6 已有完成记录 |
| T7.0 | 已实现详情路由、侧列、动作面板和开发代理。[详情测试](../test/pages/detail.test.ts)覆盖前导零主键、切换账号和面板等。库存参数、预览、确认与回执已在 Demo 实现 |
| T7.1 | 已完成（2026-12-18）。Demo 从真实 tgz 独立安装，并在读不到框架源码的沙箱里通过 K07，见下方记录。框架代码没有改动 |
| Demo | `vue-schema-admin-demo/` 为独立 Git 仓库，`main` 已通过独立安装与零售 K08 验收 |
| 原有本地文件 | 框架的 `docs/prototypes/` 与 `package-lock.json` 未跟踪。保留现场，不把它们混入 Demo 锁文件或批量提交。单独克隆仓库时可能没有原型 |

以下为 T7.1 历史基线。当前结果见本页 T7.2 完成记录。此前在框架仓库使用已有依赖运行，Node 22.15.0，pnpm 10.33.0，npm 10.9.2。以下为本机结果。

| 命令 | 结果 |
| --- | --- |
| `pnpm typecheck` | 通过 |
| `pnpm test` | 22 个文件、229 项全部通过 |
| `pnpm build` | 通过，8 个导出目标存在 |
| `pnpm lint` | 失败，25 个错误均在未跟踪的 `docs/prototypes/shared/app.js` 和 `data.js`。复核原型归属和检查范围，保留原文件及现有规则，记录复测结果 |
| `pnpm pack:tgz` | 通过。`lh199.123-vue-schema-admin-0.1.0-alpha.1.tgz`，192143 字节，100 个文件，SHA-256 `4631a89d467f89337ae712b30c001e10bb227e9e693c439288977a153dfdb74e`。代码与 `8e5d098` 一致，包内 `README.md` 取自工作区 |
| `pnpm verify:consumers`（Node 22.15.0） | 9 个环境里 8 个通过，E4 纯服务端失败，见下方待决问题 |
| `node scripts/verify-consumers.mjs`（Node 24.14.0，npm 与 pnpm 版本同上） | 9 个环境全部通过。`artifacts/consumer-report.json` 是这一次的报告，Node 22 的报告另存在 Demo 的 `docs/t7.1-k07/` |

## T7.1 完成记录（2026-12-18）

- **框架仓库**没有代码改动，只运行了检查、打包与消费验证，新增 `artifacts/`（已被忽略）。
- **Demo 仓库新增**（T7.1 时）：`package.json`、`package-lock.json`、`tsconfig.json`、`.gitignore`、`.nvmrc`、`.env.example`、`README.md`、`vendor/` 里的 tgz、`config/config.default.ts`、`app/main.ts`、`app/api/product.ts`、`model/product/model.ts`、`scripts/check-isolation.mjs`、`docs/t7.1-k07/`。框架只经 `file:vendor/<tgz>` 引入，依赖版本全部写死。
- **Demo 的范围**：只放让页面能启动的最小只读骨架。商品模型有五个字段，没有动作、视图、权限键与工作区；接口映射固定返回空列表。部署路径是 `/admin/`，没有配置接口前缀、身份与请求客户端。`.env.example` 只是示例，目前没有读取方。
- **接入约定可检查**：`npm run check:isolation` 共 15 项（构建前 14 项），核对锁文件里框架包的来源与摘要、已安装内容与 tgz 逐文件一致、依赖树、软链、公开入口与 `vsa` 所需依赖的解析路径，以及源码、配置、框架包和产物里有没有指向框架源码或本机的路径。改动 tgz、仓库外软链、深入包内部导入、跨仓库相对导入、路径别名、`link:` 六种写法已确认会被判失败。
- **隔离方式**：把 Demo 复制到工作区之外的临时目录，用 macOS `sandbox-exec` 禁止读取整个工作区，在其中运行 `npm ci`、`vsa check`、`tsc --noEmit`、`vsa build`、`vsa preview`、`vsa dev`。沙箱内读框架文件返回 `Operation not permitted`。没有移动、重命名或删除框架目录。脚本与配置在 Demo 的 `docs/t7.1-k07/clean-room.sh` 与 `deny-workspace.sb`。
- **页面证据**：生产预览与开发服务都显示外壳、菜单、页头、筛选栏与空态；样式令牌与 UI 规范一致，明暗主题生效，`html` 的 `color-scheme` 保持 `normal`。构建产物与 Demo 目录内的构建逐文件一致。截图 4 张，均为 1440 宽，在 `docs/t7.1-k07/screenshots/`。
- **旧包缺口**：工作区里没有上一阶段的 tgz。T7.5 的升级路径以 Demo `vendor/` 里的这一份为基线，换包前先把它另存到 `vendor/` 之外。阶段 6 的包可以从提交 `2112bba` 独立构建并标明来源。不要用当前包冒充旧版。

待决问题：

| 问题 | 现象 | 影响 |
| --- | --- | --- |
| E4 在 Node 22.15.0 下失败 | 服务端默认用 Node 原生 `import()` 加载 `.ts`，依赖默认开启的类型剥离。Node 22.15.0 报 `Unknown file extension ".ts"`，Node 24.14.0 通过。框架单测传入了自己的 `importModule`，所以没有暴露 | 包声明的 `engines.node >=20.19.0` 对服务端入口偏宽。Demo 已固定 Node 24.14.0。需要决定：收紧 `engines` 并写明版本要求，或让默认加载器在不支持类型剥离的 Node 上给出可定位的错误 |
| `pnpm lint` 未通过 | 25 个错误全在未跟踪的原型文件 | 原型一旦进入 CI 的检查范围就会失败，需决定原型归属与检查范围 |

复测时注意：

- 复制 Demo 时排除项要写成 `/dist`、`/node_modules`、`/.git`。`rsync --exclude dist` 会连带排除 `node_modules` 里所有同名的 `dist` 目录。
- 消费验证需要联网安装依赖、监听本机端口，并会重建系统临时目录里的 `vsa-consumers`。
- 包尚未发布到 npm，Demo 依赖的是 `vendor/` 里的文件。更新 Demo 的框架包后，要同时更新锁文件并重跑 `npm run check:isolation`。

## T7.2 完成记录（2026-12-18）

**K08 已通过。按用户要求停止，未进入 T7.3。** 开工前分别核对 Git 状态，保留原型、旧锁文件、Demo 与两份 tgz。

- 框架基于 `8e5d098` 修改 [query.ts](../app/pages/common/query.ts)，增加[共享查询契约测试](../test/pages/query-contract.test.ts)。面板关闭后，缓存失效使用仍在订阅的详情查询，避免核实后清空页面。未改公开 API。
- Demo 固定 Node 24.14.0，锁文件只安装 `vendor/*-k08.tgz`。包内版本仍为 0.1.0-alpha.1，SHA-256 为 `96235a35892b2cd0926a5eb13bf9bbf5c38ed0f45244a81c95fba3a384584acd`。旧包及原消费报告在 Demo 的 `docs/t7.1-k07/baseline/`。后续重打包前保存 artifacts。
- 框架类型、230 项测试、生产构建和改动文件 ESLint 通过。全仓 lint 仍有原型文件的 25 项既有错误。框架声明的最低 Node 版本与服务端加载 TS 的兼容问题仍待处理。
- Demo 从隔离目录通过 npm ci、check、typecheck、build、17 项隔离检查及 41 项自动化测试。Chrome 实测调整、并发、权限、切区、落盘丢响应与重启回读。运行说明见工作区 `vue-schema-admin-demo/README.md`，审查、截图、命令与复测证据见同仓库 `docs/t7.2-k08/README.md`。
- 框架消费矩阵在 Node 24.14.0、npm 10.9.2、pnpm 10.33.0 下通过，含 N10 逐文件比对。初次比对时两个包管理器解析出不同版本的 Floating UI，仅在零售测试项目中按 Demo 锁文件固定 core、dom 1.8.0 和 utils 0.2.12。pnpm 12.4.1 安装开发依赖停滞，未计为通过。
- 演示存储只支持单进程。数据文件默认在 Demo 的 `data/demo.json`，恢复出厂数据前停服并备份。重启验证期间禁止重置。

## T7.3 完成记录（2026-12-21）

基于框架 d418622、Demo 91cb382。本地修复编辑抽屉更新草稿时未复核已报错字段的问题并扩充组件测试。框架类型、改动文件 ESLint、230 项测试和构建通过。全仓原型 lint 与旧版 Node 兼容性仍沿用历史说明。

Demo 的 crm/ 是独立模拟宿主，使用真实 HTTP、内存数据、模拟 SSO、独立 npm 锁文件。CRM 使用 vendor/*-crm.tgz，零售继续使用原 K08 包。两包同版本不同摘要，勿混用。CRM 使用 Vue Router 4.5.1，4.6.5 的严格可选属性声明问题未修复。N01、N03、Chrome 和原零售回归见 Demo 仓库 docs/t7.3-crm/acceptance.md。未开始接入文档复核。

## T7.4 完成记录（2026-12-21）

仅凭公开文档与真实 tgz，在禁止读取工作区的沙箱里从仓库外复现了从零搭建、纯服务端、嵌入已有系统三种接入，N03 的文档复核通过。完整过程、问题清单与未验证项见[接入复核与验收记录](t7.4-access.md)，逐项结果与每条命令的输出在 `docs/t7.4-access/`。框架与 Demo 都有未提交的改动，交接时没有提交、推送或发布。

- **文档**：框架 README 重写；新增 10 篇公开接入文档（快速开始、接入已有后端、模型、数据提供器、身份与权限、自定义与主题、嵌入已有 Vue 系统、可选服务端、API 速查、常见问题）。文档里的 62 个示例文件全部由 `pnpm verify:access`（`scripts/verify-access.mjs` 与 `scripts/access/`）提取后真实验证；再改文档时重跑它。
- **框架代码**：三处修复各带回归测试，公开 API 没有变化。详情页的主操作沿用模型声明的 `edit` 文案；诊断页如实说明控件与面板的注册只在页面里检查；金额区间筛选的可访问名称落到输入框上。类型检查、232 项测试、构建通过（T7.3 是 230 项）。`package.json` 新增 `verify:access`，`.gitignore` 放行 `docs/**/*.log`。
- **候选包**：版本仍是 `0.1.0-alpha.1`，SHA-256 `ec6490c9a9d0f3d9ae3d1b4c03bfe5fbef26c00b81b7afee4b5ff80bbce316fd`，198482 字节，100 个文件。重新打包摘要不变。
- **Demo**：零售与 CRM 都改用 `vendor/lh199.123-vue-schema-admin-0.1.0-alpha.1-t74.tgz`，两份锁文件已更新。原 K08 包与 CRM 包移到 Demo 的 `docs/t7.4-access/baseline/`，摘要与 T7.2、T7.3 的记录一致。零售 17 项隔离检查、41 项测试、类型检查与构建通过；CRM 构建通过，T7.3 的浏览器验收在仓库外的副本里重跑通过。两份 README 重写。
- **历史产物**：旧版 `pnpm pack:tgz` 会清空 `artifacts/`。重新打包前已把 K08 时期的消费报告与 T7.3 的 CRM 包复制到 Demo 的 `docs/t7.4-access/baseline/`。
- **截图**：两份仓库的 `docs/images/`，由 Demo 的 `docs/t7.4-access/screenshots.mjs` 从生产预览截取。
- **消费矩阵**：`pnpm verify:consumers` 9 项全部通过（Node 24.14.0、npm 11.9.0、pnpm 10.33.0）。第一次运行 N10 未通过：测试夹具 `test/consumers/retail/` 的 `pnpm.overrides` 在 pnpm 10 下被忽略，已挪到同目录的 `pnpm-workspace.yaml`。日志在 `docs/t7.4-access/consumers.log`。
- **T7.4 留下的三项**：`pnpm lint` 的原型错误与 `engines.node` 偏宽已在 T7.5 处理；同版本多份内容不同的包，版本号仍待定。

## T7.5 原验收记录（历史 alpha.1）

全量回归与最终验收完成，报告在[最终验收报告](phase-7/final-acceptance.md)，日志在 `docs/phase-7/` 与 Demo 的 `docs/t7.5-final/`。

- **代码基线**：框架仍是 `stage-7-demo` 的 `d418622`，T7.3～T7.5 的改动全部未提交（54 个修改、21 个未跟踪项）；Demo 仍是 `main` 的 `91cb382`，改动同样未提交。没有提交、推送、打标签或发布。
- **候选包**：`0.1.0-alpha.1`，SHA-256 `b8238ea01b3dcc1ca794b054cd89ae69ef4b31b35765d7f6f30facb4609c1347`，202074 字节，103 个文件，在框架的 `artifacts/` 与 Demo 的 `vendor/…-t75.tgz`。历史包都保留在 Demo 的 `docs/` 各阶段 `baseline/` 下。
- **结果**：45 项验收全部通过；框架 237 项测试、类型检查、全仓 lint、构建；消费矩阵 9 项；接入复核 336 项；Demo 零售 44 项与 17 项隔离检查；CRM 验收；升级、pnpm、Vite 7 共 43 项；Node 矩阵 6 个版本；UI/UX 32 组截图与 8 项键盘焦点。
- 原 Beta 放行意见已撤回。当前验证范围和未测项目见[修复复测](phase-7/recheck.md)。
- 此处历史包已归档，不再用于当前业务安装。

## 后续任务与验收

| 顺序 | 要交付的结果 | 验收重点 |
| --- | --- | --- |
| T7.2 已验收 | 零售商品、库存动作、真实 HTTP、持久化与数据重置 | K08，华东 P-1001 从 12 / v7 减至 9 / v8。覆盖阈值、重放、冲突、权限、跨区、丢响应与重启。断网核实和重启回读之间不得重置数据 |
| T7.3 已验收 | 在已有 CRM 宿主接入客户页与负责人控件 | 使用独立模拟宿主。保留登录、主题、组织树，验证 offset/limit、前导零、脱敏、换号隔离及卸载恢复。记录宿主是否为模拟环境 |
| T7.4 已完成 | 两份接入 README、截图、问题清单 | 仅凭文档复现两种接入，不依赖框架内部代码。记录见 [t7.4-access.md](t7.4-access.md)，逐项结果在 `docs/t7.4-access/` |
| T7.5 本地验收通过 | 45 项验收与打包、消费复测 | 见[复测报告](phase-7/recheck.md)。读屏软件实际朗读尚未验证 |
| 发布 alpha（待决定） | 提交两个仓库的改动并发布 | 需要先定版本号；发布命令带 `--tag`。不发布到 npm 的注册表之前，Demo 继续用 `vendor/` 里的 tgz |

每次交接更新本页的代码基线、下一项和结果。按[证据要求](development-plan.md#evidence)逐项记录任务号、环境、输入、预期、实际、命令、产物摘要、证据位置与复测结果，区分通过、失败、未执行和模拟。框架 249 项、Demo 45 项自动化测试与 45 项阶段验收用例分别统计。
