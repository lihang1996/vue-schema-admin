# T7.5 后续 UI 一致性修复

2026-12-22。本轮本机 macOS、Node 24.14.0、Chrome 159，框架和两个业务入口只使用一份 `0.1.0-alpha.3`。本地打包 203385 字节，104 个文件。SHA-256 为 `caf13ea4ebfdda9dff11fca2a592daf4c3de14aad8fd5ba68268ea51f2ab6329`。没有提交、推送或发布。上一轮非 UI 问题见[独立复核记录](recheck.md)。

## 框架与接入边界

1. **组织与成员选择**。原 CRM 自写样式留给浏览器绘制箭头，且写死白色背景。改用 [vsa-input](../../app/pages/assets/base.css) 和[主题令牌](../../app/pages/assets/tokens.css)，箭头距右侧 12px，内容预留 36px。保留原生选择与键盘交互；强制颜色模式交回系统绘制。工作区切换继续使用独立的紧凑样式。
2. **错误与焦点**。输入框、下拉框和金额前缀容器在聚焦时保留错误色。手机端调整筛选、分段、开关、弹窗与关闭按钮的触控尺寸，允许底部按钮换行。见[手机校验](ui-review/05-error.png)和[金额校验](ui-review/10-edit.png)。
3. **宿主和业务页面**。CRM 修正暗色主题和窄屏顶栏。零售登录页分开装饰图与说明，库存面板关联必填、错误提示。业务样式与校验留在各自 Demo。[嵌入文档](../embed.md)和[扩展说明](../customization.md)已同步。

| CRM 浅色 | CRM 暗色 |
| --- | --- |
| ![浅色](ui-review/02-after-light.png) | ![暗色](ui-review/04-after-dark.png) |

## 验收与边界

- [框架](ui-review/framework.log) `pnpm lint && pnpm typecheck && pnpm test`，249 项通过。[pnpm pack:tgz](ui-review/pack.log) 构建 8 个导出目标。[pnpm verify:consumers](ui-review/consumer.log) 9 组均通过。
- 首轮嵌套选择器中的逗号被隔离脚本误分成全局选择器。简化 CSS 后重新打包，原检查规则未放宽。`node scripts/verify-access.mjs --out <新目录> --node22 <Node 22.15.0 的 bin 目录>` [342 项通过](ui-review/access.log)，含 62 个文档示例文件。
- 零售及独立副本 45 项测试、17 项隔离检查通过。CRM 独立安装、生产构建、原审批流程和 8 组控件检查通过。四个安装目录均核对锁文件与安装包全部文件。
- 零售 32 组布局、8 项键盘与焦点、登录页 16 组检查通过。阶段历史记录中的版本矩阵不作为本轮结果。详细前后对照、命令和日志在业务仓库 `docs/ui-review/README.md`。
- Chrome 模拟视口与强制颜色模式。未验证 Safari、Firefox、真机、系统选择菜单内部外观或读屏软件实际朗读。
