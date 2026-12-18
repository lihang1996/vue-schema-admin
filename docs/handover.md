# Vue Schema Admin 开发交接

**2026-12-18 · T7.2 已验收，停在本阶段，T7.3 未启动**。从包含两个仓库的工作区打开项目。先读[协作规范](../AGENTS.md)，再对照[阶段 7 任务与库存断言](development-plan.md#stage7)。本页集中记录进度，不另设状态文件。

## 接手时的基线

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

## 后续任务与验收

| 顺序 | 要交付的结果 | 验收重点 |
| --- | --- | --- |
| T7.2 已验收 | 零售商品、库存动作、真实 HTTP、持久化与数据重置 | K08，华东 P-1001 从 12 / v7 减至 9 / v8。覆盖阈值、重放、冲突、权限、跨区、丢响应与重启。断网核实和重启回读之间不得重置数据 |
| T7.3 待开始 | 在已有 CRM 宿主接入客户页与负责人控件 | 先确认宿主来源，当前零售仓库未提供。保留登录、主题、组织树，验证 offset/limit、前导零、脱敏、换号隔离及卸载恢复。记录宿主是否为模拟环境 |
| T7.4 待开始 | 两份接入 README、截图、问题清单 | 仅凭文档复现两种接入，不依赖框架内部代码 |
| T7.5 待开始 | 全量证据表、生产构建与消费报告 | 对照[用例清单](technical-design.md#s17)，41 项首版必过加 E01～E04 共 45 项。补屏幕阅读器实测、npm/pnpm 独立安装、全新安装与上一阶段 tgz 升级。T7.1 原包已保留在 Demo 的 `docs/t7.1-k07/baseline/`，使用时核对摘要。后移的 E6 回退环境不抵消 N09 升级要求 |

每次交接更新本页的代码基线、下一项和结果。按[证据要求](development-plan.md#evidence)逐项记录任务号、环境、输入、预期、实际、命令、产物摘要、证据位置与复测结果，区分通过、失败、未执行和模拟。框架 230 项、Demo 41 项自动化测试与 45 项阶段验收用例分别统计。
