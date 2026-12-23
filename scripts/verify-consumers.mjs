/**
 * 依赖矩阵与消费复核（T2.2、T2.5）：把 artifacts/ 下的同一份 tgz 装进仓库外的空目录，分别验证
 *   E1 纯核心（npm）、E4 纯服务端（npm）、E2 零售前端（npm 与 pnpm）、N02 前端已有不兼容的 Fastify 4（npm）、
 *   E03 缺 element-plus 与 N04 补齐后的单一 Vue 与样式隔离（npm）、K04 开发时增删模型与 N11 非根路径深链接（npm）。
 * 每个环境记录：安装命令、锁文件中的包名、禁止出现的包、运行结果。报告写入 artifacts/consumer-report.json。
 *
 * 用法：node scripts/verify-consumers.mjs（先运行 node scripts/pack.mjs）
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const artifacts = path.join(repo, 'artifacts')
const tgzName = 'lh199.123-vue-schema-admin-' + JSON.parse(readFileSync(path.join(repo, 'package.json'), 'utf8')).version + '.tgz'
if (!tgzName) throw new Error('artifacts/ 中没有 tgz，请先运行 node scripts/pack.mjs')
const tgz = path.join(artifacts, tgzName)
const sha256 = createHash('sha256').update(readFileSync(tgz)).digest('hex')
const work = path.join(os.tmpdir(), 'vsa-consumers')
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })

const PKG = '@lh199.123/vue-schema-admin'
const FRONT = ['vue@3.5.47', 'vue-router@4.6.5', 'element-plus@2.14.9']
const FRONT_DEV = ['vite@8.4.3', '@vitejs/plugin-vue@6.1.1', 'typescript@5.9.3']
const UI = ['vue', 'vue-router', 'element-plus']

function sh(cwd, cmd, args) {
  const started = Date.now()
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, npm_config_audit: 'false', npm_config_fund: 'false' } })
  return { command: `${cmd} ${args.join(' ')}`, code: r.status, ms: Date.now() - started, out: `${r.stdout}${r.stderr}`.trim() }
}

function fixture(name, source) {
  const dir = path.join(work, name)
  mkdirSync(dir, { recursive: true })
  if (source) cpSync(path.join(repo, 'test/consumers', source), dir, { recursive: true })
  if (!existsSync(path.join(dir, 'package.json'))) writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, private: true, type: 'module' }, null, 2))
  return dir
}

/** 从锁文件读出全部已安装包名（npm 与 pnpm 各自的格式）。 */
function lockedNames(dir) {
  const names = new Set()
  const npmLock = path.join(dir, 'package-lock.json')
  if (existsSync(npmLock)) {
    for (const key of Object.keys(JSON.parse(readFileSync(npmLock, 'utf8')).packages ?? {})) {
      const m = /node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(key)
      if (m) names.add(m[1])
    }
  }
  const pnpmLock = path.join(dir, 'pnpm-lock.yaml')
  if (existsSync(pnpmLock)) {
    const text = readFileSync(pnpmLock, 'utf8')
    const section = text.split(/^packages:\s*$/m)[1]?.split(/^snapshots:\s*$/m)[0] ?? ''
    for (const m of section.matchAll(/^ {2}'?((?:@[^@/\s]+\/)?[^@\s']+)@/gm)) names.add(m[1])
  }
  return [...names].sort()
}

/**
 * 找出不限定在实例根节点内的规则：选择器里既没有 .vsa / data-vsa，也不是 .el-*（Element Plus 组件自身）。
 * 关键帧与 @font-face 不算。返回选择器与它声明的属性名。
 */
function globalRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out = []
  const stack = []
  let buf = ''
  let current = null
  for (const ch of text) {
    if (ch === '{') {
      const head = buf.trim()
      buf = ''
      const inFrames = stack.some((s) => s.startsWith('@keyframes') || s.startsWith('@font-face'))
      if (head.startsWith('@') || inFrames) {
        stack.push(head.startsWith('@') ? head : 'frame')
        continue
      }
      // 框架的规则都挂在 .vsa / data-vsa / .el- 下；业务 .vue 的 <style scoped> 带 [data-v-…]，只作用于该组件，也不算全局。
      const loose = head.split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => !/\.vsa|data-vsa|\.el-|\[data-v-[0-9a-f]+\]/.test(s))
      current = loose.length > 0 ? { selector: loose.join(', '), props: [] } : null
      stack.push('rule')
    } else if (ch === '}') {
      const top = stack.pop()
      if (top === 'rule' && current) {
        current.props.push(...buf.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean))
        out.push(current)
        current = null
      }
      buf = ''
    } else {
      buf += ch
    }
  }
  return out
}

function distHashes(dir) {
  const out = {}
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else out[path.relative(dir, p)] = createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16)
    }
  }
  walk(path.join(dir, 'dist'))
  return out
}

const report = { tgz: tgzName, sha256, node: process.version, npm: sh(repo, 'npm', ['-v']).out, pnpm: sh(repo, 'pnpm', ['-v']).out, environments: [] }
const failures = []

function record(env) {
  const forbiddenFound = env.forbidden.filter((n) => env.installed.includes(n))
  const passed = env.steps.every((s) => s.code === 0) && forbiddenFound.length === 0 && (env.extra?.passed ?? true)
  report.environments.push({ ...env, forbiddenFound, passed, steps: env.steps.map(({ out, ...s }) => ({ ...s, tail: out.split('\n').slice(-6).join('\n') })) })
  console.log(`${passed ? '通过' : '失败'}  ${env.name}`)
  if (!passed) failures.push(env.name)
}

// E1 纯核心（P02）：只装 tgz。
{
  const dir = fixture('e1-core-npm', 'core')
  const steps = [sh(dir, 'npm', ['install', '--save-exact', tgz]), sh(dir, 'node', ['check.mjs'])]
  record({ name: 'E1 纯核心 · npm', cases: ['P02', 'E04'], steps, installed: lockedNames(dir), forbidden: [...UI, 'fastify', 'vite', '@vitejs/plugin-vue'] })
}

// E4 纯服务端（E01）：tgz + fastify。
{
  const dir = fixture('e4-server-npm', 'server')
  const steps = [sh(dir, 'npm', ['install', '--save-exact', tgz, 'fastify@5.12.9']), sh(dir, 'node', ['check.mjs'])]
  record({ name: 'E4 纯服务端 · npm', cases: ['E01', 'E04'], steps, installed: lockedNames(dir), forbidden: [...UI, 'vite', '@vitejs/plugin-vue'] })
}

// E2 零售前端：npm 与 pnpm 各装一次同一份 tgz，构建产物逐文件比对（N10）。
const builds = {}
for (const pm of ['npm', 'pnpm']) {
  const dir = fixture(`e2-retail-${pm}`, 'retail')
  const add = pm === 'npm' ? ['install', '--save-exact'] : ['add', '--save-exact']
  const addDev = pm === 'npm' ? ['install', '--save-exact', '-D'] : ['add', '--save-exact', '-D']
  const steps = [
    sh(dir, pm, [...add, tgz, ...FRONT]),
    sh(dir, pm, [...addDev, ...FRONT_DEV]),
    sh(dir, 'npx', ['vsa', 'check']),
    sh(dir, 'npx', ['tsc', '--noEmit']),
    sh(dir, 'npx', ['vsa', 'build']),
  ]
  builds[pm] = existsSync(path.join(dir, 'dist')) ? distHashes(dir) : {}
  // E02：前端入口的类型声明不引用 Node 类型或服务端入口。
  const typesDir = path.join(dir, 'node_modules', PKG, 'dist/types/app/pages')
  const leaks = []
  const scan = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) scan(p)
      else if (/from ['"](node:|fastify|.*\/server\/)|reference types="node"/.test(readFileSync(p, 'utf8'))) leaks.push(path.relative(typesDir, p))
    }
  }
  if (existsSync(typesDir)) scan(typesDir)
  // 生产包必须是 Vue 生产版：没有开发警告，也不带构建机上的源文件绝对路径。
  const assetsDir = path.join(dir, 'dist', 'assets')
  const devLeaks = existsSync(assetsDir)
    ? readdirSync(assetsDir).filter((f) => f.endsWith('.js')).filter((f) => /\[Vue warn\]|__file`?,\s*`?[^`\]]*\/app\//.test(readFileSync(path.join(assetsDir, f), 'utf8')))
    : ['dist/assets 不存在']
  record({ name: `E2 零售前端 · ${pm}`, cases: ['P03', 'P05', 'N09', 'N10', 'E02', 'E04'], steps, installed: lockedNames(dir), forbidden: ['fastify'], extra: { typeLeaks: leaks, devBuildLeaks: devLeaks, passed: leaks.length === 0 && devLeaks.length === 0 } })
}
{
  const same = JSON.stringify(builds.npm) === JSON.stringify(builds.pnpm) && Object.keys(builds.npm ?? {}).length > 0
  report.n10 = { identicalDist: same, files: builds.npm }
  console.log(`${same ? '通过' : '失败'}  N10 npm 与 pnpm 构建产物逐文件一致`)
  if (!same) failures.push('N10')
}

/** 启动 vsa dev / preview 子进程，等到打印出本地地址。返回输出读取与关闭方法。 */
async function serve(dir, args) {
  const child = spawn('npx', ['vsa', ...args], { cwd: dir, detached: true, env: { ...process.env, FORCE_COLOR: '0' } })
  let out = ''
  child.stdout.on('data', (d) => (out += d))
  child.stderr.on('data', (d) => (out += d))
  const started = Date.now()
  while (!/Local:/.test(out)) {
    if (child.exitCode !== null || Date.now() - started > 30_000) break
    await new Promise((r) => setTimeout(r, 100))
  }
  return {
    output: () => out,
    async close() {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {
        // 已退出
      }
      await new Promise((r) => setTimeout(r, 300))
    },
  }
}

async function until(check, ms = 15_000) {
  const started = Date.now()
  for (;;) {
    const value = await check()
    if (value || Date.now() - started > ms) return value
    await new Promise((r) => setTimeout(r, 200))
  }
}

const step = (command, ok, out) => ({ command, code: ok ? 0 : 1, ms: 0, out: String(out) })
const html = (url) => fetch(url, { headers: { accept: 'text/html' } }).then(async (r) => ({ status: r.status, body: await r.text() }))

// N11：部署在 /admin/ 下，直接打开或刷新深链接返回页面，静态资源带部署路径。
// K04：开发时新增、删除模型文件，入口只收录一次；写错时终端给出文件与字段路径。
{
  const dir = path.join(work, 'e2-retail-npm')
  const steps = []
  const preview = await serve(dir, ['preview', '--port', '4791'])
  try {
    const page = await html('http://localhost:4791/admin/suppliers')
    const asset = /src="(\/admin\/assets\/[^"]+\.js)"/.exec(page.body)?.[1]
    const js = asset ? await fetch(`http://localhost:4791${asset}`) : null
    steps.push(step('N11 GET /admin/suppliers', page.status === 200 && page.body.includes('<div id="app">'), `${page.status} ${page.body.slice(0, 200)}`))
    steps.push(step(`N11 GET ${asset}`, js?.status === 200, js?.status ?? '页面中没有 /admin/assets/ 脚本'))
  } finally {
    await preview.close()
  }

  const dev = await serve(dir, ['dev', '--port', '4792'])
  const brandModel = path.join(dir, 'model/brand/model.ts')
  const brandApi = path.join(dir, 'app/api/brand.ts')
  const imports = async (file) => {
    const code = await fetch('http://localhost:4792/admin/app/main.ts').then((r) => r.text())
    return (code.match(new RegExp(`from "/admin${file.replace(/\//g, '\\/').replace(/\./g, '\\.')}`, 'g')) ?? []).length
  }
  try {
    const page = await html('http://localhost:4792/admin/products')
    steps.push(step('K04 GET /admin/products（开发服务深链接）', page.status === 200 && page.body.includes('/app/main.ts'), page.status))
    mkdirSync(path.dirname(brandModel), { recursive: true })
    writeFileSync(brandApi, "export default { async list() { return { rows: [], total: 0 } } }\n")
    writeFileSync(brandModel, "import { defineResource } from '@lh199.123/vue-schema-admin'\nexport default defineResource({ id: 'brand', label: '品牌', identity: 'id', provider: 'brand', menu: { path: '/brands' }, fields: [{ id: 'id', kind: 'id', label: '编号' }] })\n")
    const added = await until(async () => (await imports('/model/brand/model.ts')) === 1)
    const reported = await until(() => /定义已更新：\d+ 个资源（[^）]*品牌/.test(dev.output()))
    steps.push(step('K04 新增模型：入口收录一次，终端报告新增的品牌', added && reported, dev.output().slice(-400)))

    writeFileSync(brandModel, "export default { id: 'brand', label: '品牌', identity: 'id', provider: 'brand', menu: { path: '/brands' }, fields: [{ id: 'id', kind: 'id', label: '编号', lsit: false }] }\n")
    const broken = await until(() => /model\/brand\/model\.ts › fields\[0\]\.lsit/.test(dev.output()))
    steps.push(step('K04 模型写错：终端给出文件与字段路径', broken, dev.output().slice(-600)))

    unlinkSync(brandModel)
    unlinkSync(brandApi)
    const removed = await until(async () => (await imports('/model/brand/model.ts')) === 0)
    const back = await until(() => /定义已修正：\d+ 个资源（(?![^）]*品牌)[^）]*）/.test(dev.output()))
    steps.push(step('K04 删除模型：入口不再收录，终端报告的资源里没有品牌', removed && back, dev.output().slice(-400)))
  } finally {
    await dev.close()
    rmSync(path.dirname(brandModel), { recursive: true, force: true })
    rmSync(brandApi, { force: true })
  }
  record({ name: 'K04 开发热更新 · N11 非根路径深链接 · npm', cases: ['K04', 'N11'], steps, installed: [], forbidden: [] })
}

// N02：前端项目已有不兼容的 Fastify 4，不需要任何调整就能安装与构建。
{
  const dir = fixture('n02-retail-fastify4-npm', 'retail')
  const steps = [
    sh(dir, 'npm', ['install', '--save-exact', 'fastify@4.29.1']),
    sh(dir, 'npm', ['install', '--save-exact', tgz, ...FRONT]),
    sh(dir, 'npm', ['install', '--save-exact', '-D', ...FRONT_DEV]),
    sh(dir, 'npx', ['vsa', 'build']),
  ]
  record({ name: 'N02 前端 + Fastify 4 · npm', cases: ['N02'], steps, installed: lockedNames(dir), forbidden: [] })
}

// E03：缺 element-plus 时 vsa 指出入口与包名。
{
  const dir = fixture('e03-missing-element-plus', 'retail')
  const install = sh(dir, 'npm', ['install', '--save-exact', tgz, 'vue@3.5.47', 'vue-router@4.6.5'])
  const dev = sh(dir, 'npm', ['install', '--save-exact', '-D', ...FRONT_DEV])
  const build = sh(dir, 'npx', ['vsa', 'build'])
  const named = build.code === 1 && build.out.includes('element-plus') && build.out.includes(`${PKG}/pages`)
  record({ name: 'E03 缺少 element-plus · npm', cases: ['E03'], steps: [install, dev, { ...build, code: named ? 0 : 1, expected: '以 1 退出并指明入口与包名' }], installed: lockedNames(dir), forbidden: ['element-plus'] })

  // N04：在同一个项目里补齐 element-plus 后能构建；只装一份 Vue；样式不越出实例根节点。
  const fix = sh(dir, 'npm', ['install', '--save-exact', 'element-plus@2.14.9'])
  const rebuild = sh(dir, 'npx', ['vsa', 'build'])
  const lock = JSON.parse(readFileSync(path.join(dir, 'package-lock.json'), 'utf8')).packages ?? {}
  const vueCopies = Object.keys(lock).filter((key) => /(^|\/)node_modules\/vue$/.test(key))
  const own = globalRules(readFileSync(path.join(dir, 'node_modules', PKG, 'dist/style.css'), 'utf8'))
  const assets = rebuild.code === 0 ? readdirSync(path.join(dir, 'dist/assets')).filter((f) => f.endsWith('.css')) : []
  const bundled = assets.flatMap((f) => globalRules(readFileSync(path.join(dir, 'dist/assets', f), 'utf8')))
  // 最终产物（含 Element Plus 表格样式）里不能有任何全局规则：不写 :root、html、body、通配符。
  const foreign = bundled
  const scoped = { code: own.length === 0 && foreign.length === 0 ? 0 : 1, command: '检查样式选择器', ms: 0, out: JSON.stringify({ own, foreign }).slice(0, 2000) }
  record({
    name: 'N04 补齐后构建 · 一份 Vue · 样式限定在实例内 · npm',
    cases: ['N04'],
    steps: [fix, rebuild, { code: vueCopies.length === 1 ? 0 : 1, command: '统计锁文件中的 vue', ms: 0, out: vueCopies.join('\n') }, scoped],
    installed: lockedNames(dir),
    forbidden: [],
    extra: { vueCopies, ownGlobalRules: own.length, foreignGlobalRules: foreign },
  })
}

writeFileSync(path.join(artifacts, 'consumer-report.json'), `${JSON.stringify(report, null, 2)}\n`)
console.log(`\n报告：${path.join(artifacts, 'consumer-report.json')}`)
if (failures.length) {
  console.error(`未通过：${failures.join('、')}`)
  process.exit(1)
}
