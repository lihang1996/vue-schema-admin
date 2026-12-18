/**
 * vsa 命令行：dev / check / build / preview。由 bin/vsa.mjs 在确认依赖齐全后加载。
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { build, createServer, preview, type ViteDevServer } from 'vite'
import { formatDiagnostic } from '../core/diagnostic'
import type { PrepareResult } from '../core/prepare'
import { checkProject } from './check'
import type { AppConfig } from '../core/config'
import { createViteConfig, renderHtml } from './config'

const HELP = `用法：vsa <命令> [选项]

命令：
  dev       启动开发服务（默认端口 5173）
  check     检查配置与模型，有错误时以非零状态退出
  build     检查后构建生产产物到 dist/
  preview   在本地预览 dist/ 中的生产产物

选项：
  --port <端口>   dev 与 preview 的端口
  --host          dev 与 preview 监听所有网卡
  --root <目录>   业务项目根目录，默认当前目录
  --api <地址>    dev 与 preview 把 apiBase 下的请求转发到该地址，例如 --api http://127.0.0.1:7001
  -h, --help      显示帮助`

/** 框架自带的文件（模板、图标）与 dist/cli.js 同在 dist/ 下。 */
const ASSET_DIR = path.dirname(fileURLToPath(import.meta.url))

async function readHtmlInputs(): Promise<{ template: string; favicon: string }> {
  const [template, icon] = await Promise.all([
    readFile(path.join(ASSET_DIR, 'view', 'entry.tpl'), 'utf8'),
    readFile(path.join(ASSET_DIR, 'favicon.svg'), 'utf8'),
  ])
  return { template, favicon: `data:image/svg+xml,${encodeURIComponent(icon.trim())}` }
}

function report(result: PrepareResult, label: string): void {
  if (result.ok) {
    const names = result.model.resources.map((r) => r.label).join('、')
    const using = result.config.project ? `，当前项目 ${result.config.project}` : ''
    const projects = result.model.projects.length ? `；项目覆盖 ${result.model.projects.join('、')} 均已检查` : ''
    console.log(`[vsa] ${label}：${result.model.resources.length} 个资源（${names}）${using}${projects}，未发现定义错误`)
    return
  }
  console.error(`[vsa] ${label}：发现 ${result.diagnostics.length} 处定义错误\n`)
  console.error(result.diagnostics.map(formatDiagnostic).join('\n\n'))
}

/** 业务项目必须具备的文件。缺失时给出具体路径，而不是让 Vite 报模糊的 404。 */
function assertProject(root: string): void {
  if (!existsSync(path.join(root, 'app', 'main.ts'))) {
    throw new Error(`[vsa] 找不到 ${path.join(root, 'app', 'main.ts')}：这是接线入口，在其中调用 createAdminApp(...).mount('#app')`)
  }
  if (existsSync(path.join(root, 'index.html'))) {
    throw new Error('[vsa] 项目根目录存在 index.html，但页面模板由框架提供且不会读取它。请删除 index.html，标题与语言改在 config/config.default.ts 中设置')
  }
}

/** 会影响模型编译结果的文件：配置、模型、数据提供器、自定义页面。 */
export function isDefinitionFile(root: string, file: string): boolean {
  const rel = path.relative(root, file).split(path.sep).join('/')
  return /^(config\/[^/]+\.ts|model\/.+\.ts|app\/api\/[^/]+\.ts|app\/pages\/[^/]+\.vue)$/.test(rel)
}

/**
 * 开发时监视定义文件：增、删、改后重新检查并在终端报告，与浏览器诊断页一致（K04）。
 * 浏览器侧由 Vite 的 import.meta.glob 重建入口并整页刷新，路由只注册一次。
 */
function watchDefinitions(vite: ViteDevServer, root: string, initiallyOk: boolean, update: (result: PrepareResult) => void): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false
  let again = false
  let lastOk = initiallyOk
  const recheck = async (): Promise<void> => {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      const result = await checkProject(root)
      update(result)
      if (result.ok && lastOk) console.log(`[vsa] 定义已更新：${result.model.resources.length} 个资源（${result.model.resources.map((r) => r.label).join('、')}）`)
      else report(result, result.ok ? '定义已修正' : '定义检查')
      lastOk = result.ok
    } catch (error) {
      console.error('[vsa] 重新检查定义失败：', error)
    } finally {
      running = false
      if (again) {
        again = false
        void recheck()
      }
    }
  }
  vite.watcher.on('all', (event, file) => {
    if (event !== 'add' && event !== 'change' && event !== 'unlink') return
    if (!isDefinitionFile(root, file)) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void recheck(), 150)
  })
  vite.httpServer?.on('close', () => {
    if (timer) clearTimeout(timer)
  })
}

export function apiProxy(target: string, apiBase: string): Record<string, { target: string; changeOrigin: boolean }> {
  let url: URL
  try {
    url = new URL(target)
  } catch {
    throw new Error(`[vsa] --api 必须是完整地址，例如 http://127.0.0.1:7001，当前为 "${target}"`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`[vsa] --api 只支持 http 与 https，当前为 "${target}"`)
  if (/^[a-z]+:\/\//i.test(apiBase)) throw new Error(`[vsa] apiBase 已是完整地址（${apiBase}），请求直接发往该地址，不需要 --api`)
  const prefix = apiBase.startsWith('/') ? apiBase : `/${apiBase}`
  if (prefix === '/') throw new Error('[vsa] apiBase 是 /，无法区分页面与接口请求；把接口放在独立前缀下，例如 apiBase: \'/api/\'')
  return { [prefix]: { target: url.origin, changeOrigin: false } }
}

export async function run(argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      port: { type: 'string' },
      host: { type: 'boolean', default: false },
      root: { type: 'string' },
      api: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  const command = positionals[0]
  if (values.help || !command) {
    console.log(HELP)
    return command || values.help ? 0 : 1
  }
  const root = path.resolve(values.root ?? process.cwd())
  const port = values.port === undefined ? undefined : Number(values.port)
  if (port !== undefined && (!Number.isInteger(port) || port <= 0 || port > 65535)) {
    throw new Error(`[vsa] --port 必须是 1–65535 的整数，当前为 "${values.port}"`)
  }
  const server = { host: values.host, ...(port === undefined ? {} : { port, strictPort: true }) }
  /** --api：开发与预览时把 apiBase 路径下的请求转发给独立的接口服务（同源，凭证与 Cookie 不跨域）。 */
  const withApi = (config: AppConfig) => (values.api === undefined ? server : { ...server, proxy: apiProxy(values.api, config.apiBase) })

  switch (command) {
    case 'check': {
      const result = await checkProject(root)
      report(result, '检查')
      return result.ok ? 0 : 1
    }
    case 'dev': {
      assertProject(root)
      let current = await checkProject(root)
      // 开发时不中断：浏览器会显示同样的诊断页，修正后热更新。
      report(current, '启动检查')
      const inputs = await readHtmlInputs()
      const vite = await createServer({
        ...createViteConfig({ root, config: current.config, html: () => renderHtml({ ...inputs, config: current.config }) }),
        server: withApi(current.config),
      })
      watchDefinitions(vite, root, current.ok, (next) => (current = next))
      await vite.listen()
      vite.printUrls()
      return -1
    }
    case 'build': {
      assertProject(root)
      const result = await checkProject(root)
      report(result, '构建前检查')
      if (!result.ok) {
        console.error('\n[vsa] 构建已停止：请先修正上面的定义错误')
        return 1
      }
      const inputs = await readHtmlInputs()
      await build(createViteConfig({ root, config: result.config, html: () => renderHtml({ ...inputs, config: result.config }) }))
      console.log(`[vsa] 构建完成：${path.join(root, 'dist')}（部署路径 ${result.config.base}）`)
      return 0
    }
    case 'preview': {
      const result = await checkProject(root)
      if (!existsSync(path.join(root, 'dist', 'index.html'))) throw new Error('[vsa] 没有找到 dist/index.html，请先运行 vsa build')
      const inputs = await readHtmlInputs()
      const vite = await preview({
        ...createViteConfig({ root, config: result.config, html: () => renderHtml({ ...inputs, config: result.config }) }),
        appType: 'spa',
        preview: withApi(result.config),
      })
      vite.printUrls()
      return -1
    }
    default:
      console.error(`[vsa] 未知命令 "${command}"\n\n${HELP}`)
      return 1
  }
}
