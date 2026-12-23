/**
 * 浏览器与本地服务的辅助：Chrome（playwright-core 装在工作区之外的独立工具目录里）、
 * 长驻进程的启动与停止、HTTP 请求、截图。
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

export const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PW_VERSION = '1.66.0'
const tools = path.join(os.tmpdir(), 'vsa-access-tools')

/** playwright-core 是验证工具，不进入任何被测项目的依赖树。 */
export function playwright() {
  const pkg = path.join(tools, 'node_modules', 'playwright-core', 'package.json')
  if (!existsSync(pkg) || JSON.parse(readFileSync(pkg, 'utf8')).version !== PW_VERSION) {
    mkdirSync(tools, { recursive: true })
    writeFileSync(path.join(tools, 'package.json'), '{"name":"vsa-access-tools","private":true}')
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund', `playwright-core@${PW_VERSION}`], { cwd: tools, stdio: 'inherit' })
    if (r.status !== 0) throw new Error('playwright-core 安装失败')
  }
  return createRequire(path.join(tools, 'package.json'))('playwright-core')
}

/**
 * 打开一个浏览器页面并记录控制台错误、失败与全部请求。
 * check() 把一项断言记入报告；errors 里的内容在关闭时必须为空（除非测试显式标记为预期）。
 */
export async function openPage(report, { viewport = { width: 1440, height: 960 }, colorScheme = 'light' } = {}) {
  const { chromium } = playwright()
  const browser = await chromium.launch({ executablePath: CHROME, headless: true })
  report.note(`Chrome ${browser.version()}，视口 ${String(viewport.width)} × ${String(viewport.height)}`)
  const context = await browser.newContext({ viewport, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', colorScheme, deviceScaleFactor: 1 })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  const errors = []
  const failed = []
  const requests = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  // 4xx/5xx 响应记成“http 状态 地址”，比浏览器那句没有地址的 Failed to load resource 更好定位。
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`http ${response.status()} ${response.request().method()} ${response.url()}`)
  })
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(`console: ${message.text()}`)
  })
  page.on('requestfailed', (request) => failed.push(`${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`))
  page.on('request', (request) => requests.push({ method: request.method(), url: request.url(), body: request.postData(), headers: request.headers() }))
  const shot = (file) => {
    mkdirSync(path.dirname(file), { recursive: true })
    return page.screenshot({ path: file })
  }
  return {
    browser,
    context,
    page,
    errors,
    failed,
    requests,
    shot,
    /** 最后统一检查控制台；expected 里的条目允许出现（例如退出登录时的 401）。 */
    close: async ({ expected = [] } = {}) => {
      const unexpected = errors.filter((line) => !expected.some((pattern) => pattern.test(line)))
      report.check('浏览器控制台没有报错，页面没有未处理的异常', unexpected.length === 0, unexpected.join('\n'))
      await browser.close()
    },
  }
}

/** 启动一个长驻进程（接口服务、vsa dev / preview、vite preview），等到输出匹配 ready。 */
export async function startProcess(report, { name, command, args, cwd, env, ready, timeout = 60_000 }) {
  const child = spawn(command, args, { cwd, detached: true, env: { ...process.env, CI: 'true', FORCE_COLOR: '0', NO_COLOR: '1', ...env } })
  let out = ''
  child.stdout.on('data', (chunk) => (out += chunk))
  child.stderr.on('data', (chunk) => (out += chunk))
  const started = Date.now()
  while (!ready.test(out) && child.exitCode === null && Date.now() - started < timeout) await new Promise((resolve) => setTimeout(resolve, 100))
  const ok = ready.test(out)
  if (ok) report.commands.push([command, ...args].join(' '))
  report.check(`${name} 已启动`, ok, out.slice(-800))
  return {
    output: () => out,
    pid: child.pid,
    stop: async () => {
      for (const signal of ['SIGTERM', 'SIGKILL']) {
        try {
          process.kill(-child.pid, signal)
        } catch {
          // 已退出
        }
        await new Promise((resolve) => setTimeout(resolve, signal === 'SIGTERM' ? 400 : 100))
      }
    },
  }
}

export async function waitUntil(check, ms = 15_000) {
  const started = Date.now()
  for (;;) {
    const value = await check()
    if (value || Date.now() - started > ms) return value
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

/** 发一个 HTTP 请求，返回状态、响应头、正文与解析后的 JSON。raw 直接作为正文发送（用来发非法的 JSON）。 */
export async function http(method, url, { body, raw, headers } = {}) {
  const content = raw ?? (body === undefined ? undefined : JSON.stringify(body))
  const response = await fetch(url, { method, headers: { ...(content === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: content, redirect: 'manual' })
  const text = await response.text()
  let json
  try {
    json = text === '' ? undefined : JSON.parse(text)
  } catch {
    json = undefined
  }
  return { status: response.status, headers: response.headers, text, json, raw: response }
}
