import type { AppConfig } from '../core/config'

/**
 * 框架默认配置。每个键都有读取方：
 * - title：外壳左上角与 HTML <title>（app/pages/dashboard、build/config.ts）
 * - base：生产部署路径，写入 Vite base 与 <base href>（build/config.ts）
 * - homePath：访问 / 时跳转的页面，null 表示第一个菜单（app/pages/index.ts）
 * - pageSize：列表默认每页条数（resource-view）
 * - locale、timeZone：数字、金额、时间的格式化（resource-view → core/format.ts）
 */
const defaults: AppConfig = {
  title: '管理后台',
  base: '/',
  homePath: null,
  pageSize: 20,
  locale: 'zh-CN',
  timeZone: 'Asia/Shanghai',
}

export default defaults
