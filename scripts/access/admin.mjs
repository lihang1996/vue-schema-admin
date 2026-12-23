/**
 * 场景 A：从零创建一个后台。四个阶段依次在同一个项目上进行，每个阶段的文件都来自公开文档：
 *   1. 快速开始（getting-started.md + backend.md）      只读列表，不接身份
 *   2. 身份与权限（auth.md + data-provider.md 的辅助）  登录闸门
 *   3. 完整示例（model.md + data-provider.md + customization.md）
 *   4. 项目覆盖（model.md 的配置）
 * 另外核对 vsa 命令行的行为与文档一致。
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { globalRules } from './css.mjs'
import { http, openPage, startProcess, waitUntil } from './browser.mjs'
import { PKG, Report, assertIsolation, examples, read, readmeExample, repo, sandboxOptions, sha256, write, writeExamples } from './lib.mjs'
import { adminSuite } from './suite-admin.mjs'

/** 文档 package.json 里引用的文件名；候选包无论叫什么，都按这个名字放进 vendor/。 */
export const TGZ_NAME = `lh199.123-vue-schema-admin-${JSON.parse(readFileSync(path.join(repo, 'package.json'), 'utf8')).version}.tgz`
const FRONT = ['vue', 'vue-router', 'element-plus', 'vite', '@vitejs/plugin-vue']

/** 能用沙箱时，让长驻进程也在禁止读取工作区的沙箱里运行。 */
function boxed(command, args) {
  const so = sandboxOptions()
  return so.sandbox ? { command: 'sandbox-exec', args: ['-f', so.profile, command, ...args] } : { command, args }
}

export function createAdmin(work, tgz, dir) {
  writeExamples(dir, [
    ['getting-started.md', 'package.json'],
    ['getting-started.md', 'tsconfig.json'],
    ['getting-started.md', 'config/config.default.ts'],
    ['getting-started.md', 'app/main.ts'],
    ['getting-started.md', 'model/supplier/model.ts'],
    ['getting-started.md', 'app/api/supplier.ts'],
    ['backend.md', 'mock-api.mjs'],
  ])
  mkdirSync(path.join(dir, 'vendor'), { recursive: true })
  cpSync(tgz, path.join(dir, 'vendor', TGZ_NAME))
  return dir
}

/** 启动接口服务与 vsa preview，跑完 fn 后关闭。preview 服务的是磁盘上的 dist/。 */
export async function withPreview(report, dir, { backendPort, previewPort, backend = 'mock' }, fn) {
  const procs = []
  let api = `http://127.0.0.1:${String(backendPort)}`
  try {
    if (backend === 'mock') {
      procs.push(await startProcess(report, { name: 'mock 接口服务', ...boxed('node', ['mock-api.mjs']), cwd: dir, env: { PORT: String(backendPort) }, ready: /mock api:/ }))
    }
    procs.push(await startProcess(report, { name: `vsa preview（端口 ${String(previewPort)}，对接 ${backend}）`, ...boxed('npx', ['vsa', 'preview', '--port', String(previewPort), '--api', api]), cwd: dir, ready: /Local:/ }))
    await fn({ base: `http://localhost:${String(previewPort)}/admin/`, api: `${api}/` })
  } finally {
    for (const proc of procs.reverse()) await proc.stop()
  }
}

function checkDist(report, dir, label) {
  const html = read(dir, 'dist/index.html')
  const assets = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map((match) => match[1])
  const built = readdirSync(path.join(dir, 'dist/assets'))
  const missing = assets.filter((asset) => !built.includes(path.basename(asset)))
  report.check(`${label}：页面引用的脚本与样式都在 dist/ 里，带部署路径`, assets.length >= 2 && missing.length === 0 && assets.every((asset) => asset.startsWith('/admin/assets/')), assets.join('、'))
  const cssFiles = built.filter((file) => file.endsWith('.css'))
  const css = cssFiles.map((file) => read(dir, `dist/assets/${file}`)).join('\n')
  report.check(`${label}：样式限定在实例根节点，没有全局规则`, cssFiles.length === 1 && /\.vsa-app\b/.test(css) && css.includes('--vsa-primary') && globalRules(css).length === 0, globalRules(css).slice(0, 5).join(' | '))
  const js = built.filter((file) => file.endsWith('.js')).map((file) => read(dir, `dist/assets/${file}`)).join('\n')
  report.check(`${label}：生产包是 Vue 生产版，不带源文件路径`, !/\[Vue warn\]|__file`?,\s*`?[^`\]]*\/app\//.test(js))
  report.check(`${label}：产物里没有服务端代码`, !/createAdminServer|VSA_E_HANDLER_NOT_FOUND|fastify/.test(js))
}

function negativeIsolation(report, dir) {
  // 断言本身要能发现违规：在项目里种一个指向项目外的软链，用独立的报告确认它被判失败，再清理。
  const probeFile = path.join(dir, '..', 'isolation-probe.json')
  const probe = new Report(probeFile, { quiet: true })
  const link = path.join(dir, 'node_modules', 'vsa-access-outside')
  // 指向项目上一级目录（项目之外）
  symlinkSync(path.join(dir, '..'), link)
  try {
    assertIsolation(probe, dir, { forbidden: [], required: [] })
    const failed = probe.steps.filter((step) => !step.ok)
    report.check('隔离断言能发现指向项目外的软链（反例）', failed.some((step) => step.name.includes('软链')), failed.map((step) => step.name).join('；') || '没有判失败')
  } finally {
    rmSync(link, { force: true })
    rmSync(probeFile, { force: true })
    rmSync(probeFile.replace(/\.json$/, '.log'), { force: true })
  }
}

async function quickStartBrowser(report, { base, shots = {} }) {
  const s = await openPage(report)
  const { page, requests } = s
  const lists = () => requests.filter((r) => r.url.includes('/api/suppliers'))
  try {
    await page.goto(`${base}suppliers`)
    await page.locator('tbody tr', { hasText: '华东云杉商贸' }).waitFor()
    report.check('快速开始：不接身份也能看到列表', (await page.locator('.vsa-list__count').innerText()) === '共 43 条' && (await page.locator('.vsa-list__foot').innerText()).includes('3 页'))
    report.check('快速开始：只实现了 list，页面是只读的', (await page.getByRole('button', { name: /新建|编辑/ }).count()) === 0 && (await page.locator('.vsa-table__open').count()) === 0)
    report.check('快速开始：列与模型一致', (await page.locator('th').allInnerTexts()).join('|') === '编号|供应商名称|地区|状态', (await page.locator('th').allInnerTexts()).join('|'))
    report.check('快速开始：列表请求带页码与页长', /[?&]page=1&pageSize=20/.test(lists()[0]?.url ?? ''), lists()[0]?.url)
    await page.locator('.vsa-list__toggle').click()
    await page.getByRole('search', { name: '筛选条件' }).getByLabel('地区', { exact: true }).selectOption({ label: '华东' })
    await page.getByRole('button', { name: '查询' }).click()
    await waitUntil(async () => (await page.locator('.vsa-list__count').innerText()) === '共 15 条')
    report.check('快速开始：筛选随请求发出并写进地址栏', page.url().includes('f.region=east') && /[?&]region=east/.test(lists().at(-1)?.url ?? ''), `${lists().at(-1)?.url}\n${page.url()}`)
    await page.getByRole('button', { name: '重置' }).click()
    await waitUntil(async () => (await page.locator('.vsa-list__count').innerText()) === '共 43 条')
    await page.getByRole('button', { name: '第 2 页' }).click()
    await waitUntil(async () => (await page.locator('.vsa-list__foot').innerText()).includes('21–40 条'))
    await page.reload()
    await page.locator('tbody tr', { hasText: 'S-021' }).waitFor()
    report.check('快速开始：翻页后刷新，页码保留', /[?&]page=2/.test(page.url()))
    if (shots.quickStart) await s.shot(shots.quickStart)
    await s.close()
  } finally {
    await s.browser.close().catch(() => undefined)
  }
}

async function authBrowser(report, { base }) {
  const s = await openPage(report)
  const { page, requests } = s
  const signIn = async (username) => {
    await page.fill('input[name="username"]', username)
    await page.fill('input[name="password"]', 'demo')
    await page.click('button[type="submit"]')
  }
  try {
    await page.goto(`${base}suppliers`)
    await page.getByText('请先登录').waitFor()
    report.check('身份：未登录时不请求业务数据', requests.filter((r) => r.url.includes('/api/suppliers')).length === 0)
    await page.getByRole('button', { name: '去登录' }).click()
    await page.waitForURL(/\/admin\/login\.html\?next=/)
    report.check('身份：“去登录”跳到宿主的登录页并带回跳地址', true)
    await signIn('admin')
    await page.locator('tbody tr', { hasText: '华东云杉商贸' }).waitFor()
    report.check('身份：登录后回到原地址，会话由接口读取', page.url().includes('/admin/suppliers') && requests.some((r) => r.url.includes('/api/session') && r.headers['x-vsa-workspace'] === 'east'), page.url())
    report.check('身份：页头显示当前工作区', (await page.locator('.vsa-list__context').innerText()).includes('华东'))
    await page.evaluate(() => sessionStorage.setItem('supplier-admin.token', 'invalid-token'))
    await page.reload()
    await page.getByText('请先登录').waitFor()
    report.check('身份：令牌失效时回到未登录，并清掉失效的令牌', (await page.evaluate(() => sessionStorage.getItem('supplier-admin.token'))) === null)
    await page.getByRole('button', { name: '去登录' }).click()
    await page.waitForURL(/login\.html/)
    await signIn('viewer')
    await page.locator('tbody tr', { hasText: '华东云杉商贸' }).waitFor()
    report.check('身份：另一个账号登录后正常读取', true)
    await s.close({ expected: [/401/] })
  } finally {
    await s.browser.close().catch(() => undefined)
  }
}

async function projectBrowser(report, { base }) {
  const s = await openPage(report)
  const { page, requests } = s
  try {
    await page.goto(`${base}login.html`)
    await page.fill('input[name="username"]', 'admin')
    await page.fill('input[name="password"]', 'demo')
    await page.click('button[type="submit"]')
    await page.locator('nav[aria-label="主导航"] a[aria-label="合作方"]').click()
    await page.locator('h1.vsa-list__title', { hasText: '合作方' }).waitFor()
    await page.locator('tbody tr', { hasText: 'S-001' }).waitFor()
    report.check('项目覆盖：资源改名、移除字段、移动字段，新字段排在末尾', (await page.locator('th').allInnerTexts()).join('|') === '|编号|合作方名称|城市|地区|供应商等级|年合作金额|状态|合作开始日期|备注数|结算方式|操作', (await page.locator('th').allInnerTexts()).join('|'))
    // 动作文案在模型里显式声明，项目覆盖只改了资源名称。
    await page.getByRole('button', { name: '新建供应商' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '新建', exact: true }).waitFor()
    report.check('项目覆盖：表单同步变化', (await page.getByRole('dialog').locator('[data-field="contact"], [data-field="phone"]').count()) === 0 && (await page.getByRole('dialog').getByLabel('结算方式').count()) === 1)
    await page.getByRole('dialog').getByLabel('合作方名称').fill('华北测试合作方')
    await page.getByRole('dialog').getByLabel('地区').selectOption({ label: '华北' })
    await page.getByRole('dialog').getByLabel('城市').locator('option', { hasText: '北京' }).waitFor({ state: 'attached' })
    await page.getByRole('dialog').getByLabel('城市').selectOption({ label: '北京' })
    await page.getByRole('dialog').getByLabel('年合作金额').fill('100')
    await page.getByRole('dialog').getByLabel('结算方式').selectOption({ label: '月结' })
    await page.getByRole('dialog').getByRole('button', { name: '新建', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByText('已新建合作方').waitFor()
    const body = JSON.parse(requests.filter((r) => r.method === 'POST' && r.url.includes('/api/suppliers')).at(-1)?.body ?? '{}')
    report.check('项目覆盖：新字段随新建提交，被移除的字段不出现', body.settlement === 'monthly' && !('contact' in body) && !('phone' in body), JSON.stringify(body))
    // 新记录没有联系人：列表必须照常重新加载。它排在第 3 页，用名称筛选把它找出来。
    await page.getByText('已新建合作方').waitFor()
    await waitUntil(async () => (await page.locator('.vsa-list__count').innerText().catch(() => '')) === '共 44 条')
    const total = await page.locator('.vsa-list__count').innerText().catch(() => '没有总数')
    await page.locator('.vsa-list__toggle').click()
    await page.getByRole('search', { name: '筛选条件' }).getByLabel('合作方名称').fill('华北测试合作方')
    await page.getByRole('button', { name: '查询' }).click()
    await page.locator('tbody tr', { hasText: '华北测试合作方' }).waitFor()
    report.check('项目覆盖：新建后列表重新加载，缺少被移除字段的记录可以正常显示', total === '共 44 条' && (await page.locator('.vsa-list__count').innerText()) === '共 1 条', `新建后：${total}；筛选后：${await page.locator('.vsa-list__count').innerText()}`)
    await s.close()
  } finally {
    await s.browser.close().catch(() => undefined)
  }
}

/**
 * 无论中途哪一步失败都返回项目目录：后面的场景要用它的生产产物与 Vite。
 * 中途失败时记一条“流程中断”，后面的阶段不再执行。
 */
export async function runAdmin(report, options) {
  const ports = { mock: 7301, preview: 7302, previewAuth: 7303, previewFull: 7304, previewProject: 7305, fastify: 7306 }
  const dir = path.join(options.work, 'supplier-admin')
  try {
    await runAdminPhases(report, options, { dir, ports })
  } catch (error) {
    report.check('场景 A · 从零创建后台：流程中断', false, error instanceof Error ? `${error.message}\n${(error.stack ?? '').split('\n').slice(1, 6).join('\n')}` : String(error))
  }
  return { dir, ports, withPreview }
}

async function runAdminPhases(report, { work, tgz, shots }, { dir, ports }) {
  // 以空项目实跑公开文档里的 mkdir 参数，拒绝把任意 Markdown 传给 shell。
  const setup = read(repo, 'docs/getting-started.md').match(/^mkdir supplier-admin && cd supplier-admin\nmkdir (.+)$/m)
  if (!setup || setup[1] !== '-p vendor app/api app/lib config model/supplier') throw Error('快速开始目录清单已变化，请核对命令')
  report.run('建立空白项目', 'mkdir', ['supplier-admin'], { cwd: work })
  report.run('快速开始目录', 'mkdir', setup[1].split(' '), { cwd: dir })
  createAdmin(work, tgz, dir)
  const so = sandboxOptions()
  const sandboxed = (name, command, args, options = {}) => report.run(name, command, args, { cwd: dir, ...so, ...options })

  // ── 1. 快速开始 ─────────────────────────────────────────────
  report.section('场景 A · 从零创建后台 · 阶段 1 快速开始')
  const digest = sandboxed('shasum -a 256 核对安装包摘要', 'shasum', ['-a', '256', path.join('vendor', TGZ_NAME)])
  report.check('摘要与候选包一致', digest.out.includes(sha256(tgz)), `${digest.out}\n${sha256(tgz)}`)
  sandboxed('按 package.json 安装依赖', 'npm', ['install', '--no-audit', '--no-fund'])
  if (so.sandbox) {
    const denied = report.run('沙箱内读取框架源码被拒绝', 'sandbox-exec', ['-f', so.profile, 'cat', path.join(repo, 'package.json')], { cwd: dir, expect: 1 })
    report.check('沙箱拒绝读取已存在的文件', /Operation not permitted|Permission denied/.test(denied.out), denied.out)
  } else report.note('当前平台不支持 sandbox-exec，跳过“读取框架源码被拒绝”的检查')
  assertIsolation(report, dir, { forbidden: ['fastify'], required: FRONT, label: '纯前端项目' })
  negativeIsolation(report, dir)
  const check = sandboxed('vsa check', 'npx', ['vsa', 'check'])
  report.check('vsa check 报告 1 个资源', /1 个资源（供应商），未发现定义错误/.test(check.out), check.out)
  sandboxed('vue-tsc 类型检查', 'npx', ['vue-tsc', '--noEmit'])
  const build = sandboxed('vsa build', 'npx', ['vsa', 'build'])
  report.check('vsa build 输出产物目录与部署路径', /构建完成.*dist（部署路径 \/admin\/）/.test(build.out), build.out)
  checkDist(report, dir, '快速开始')
  await withPreview(report, dir, { backendPort: ports.mock, previewPort: ports.preview }, (ctx) => quickStartBrowser(report, { ...ctx, shots }))

  const mock = await startProcess(report, { name: 'mock 接口服务', ...boxed('node', ['mock-api.mjs']), cwd: dir, env: { PORT: String(ports.mock) }, ready: /mock api:/ })
  try {
    const server = await startProcess(report, { name: 'vsa dev', ...boxed('npx', ['vsa', 'dev', '--port', String(ports.previewAuth), '--api', `http://127.0.0.1:${String(ports.mock)}`]), cwd: dir, ready: /Local:/ })
    try {
      const page = await http('GET', `http://localhost:${String(ports.previewAuth)}/admin/suppliers`, { headers: { accept: 'text/html' } })
      report.check('vsa dev：深链接返回页面，入口是 app/main.ts', page.status === 200 && page.text.includes('/admin/app/main.ts'))
      const api = await http('GET', `http://localhost:${String(ports.previewAuth)}/api/suppliers`)
      report.check('vsa dev --api：把接口请求转发给接口服务', api.status === 200 && api.json?.data?.total === 43)
    } finally {
      await server.stop()
    }
  } finally {
    await mock.stop()
  }

  // ── 2. 身份与权限 ───────────────────────────────────────────
  report.section('场景 A · 阶段 2 接入登录（auth.md）')
  writeExamples(dir, [
    ['auth.md', 'app/main.ts'],
    ['auth.md', 'app/session.ts'],
    ['auth.md', 'public/login.html'],
    ['data-provider.md', 'app/lib/http.ts'],
  ])
  sandboxed('vsa check（接入会话后）', 'npx', ['vsa', 'check'])
  sandboxed('vue-tsc 类型检查（接入会话后）', 'npx', ['vue-tsc', '--noEmit'])
  sandboxed('vsa build（接入会话后）', 'npx', ['vsa', 'build'])
  checkDist(report, dir, '接入登录')
  await withPreview(report, dir, { backendPort: ports.mock, previewPort: ports.previewAuth }, (ctx) => authBrowser(report, ctx))

  // ── 2b. README 里的节选 ────────────────────────────────────
  report.section('场景 A · README 里的节选')
  const normalize = (code) => code.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n').replace(/\s+/g, '').replace(/,([}\]])/g, '$1')
  const same = (file) => normalize(readmeExample(file)) === normalize(examples('getting-started.md').get(file)?.code ?? '')
  report.check('README 的配置与入口和快速开始里的完整文件一致（忽略注释与空白）', same('config/config.default.ts') && same('app/main.ts'))
  write(dir, 'model/supplier/model.ts', readmeExample('model/supplier/model.ts'))
  write(dir, 'app/api/supplier.ts', readmeExample('app/api/supplier.ts'))
  const excerpt = sandboxed('vsa check（README 的模型节选）', 'npx', ['vsa', 'check'])
  report.check('README 的模型节选能通过检查', /1 个资源（供应商），未发现定义错误/.test(excerpt.out), excerpt.out)
  sandboxed('vue-tsc 类型检查（README 的模型与接口映射节选）', 'npx', ['vue-tsc', '--noEmit'])
  sandboxed('vsa build（README 的节选）', 'npx', ['vsa', 'build'])
  // 服务端的两段节选不能单独替换完整文件（未引用的规则会让启动失败），核对它们逐行取自完整示例。
  for (const file of ['serve.ts', 'app/router/api.ts']) {
    const lines = readmeExample(file).split('\n').map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('//'))
    const full = examples('server.md').get(file)?.code ?? ''
    report.check(`README 的 ${file} 节选逐行取自 server.md 的完整文件`, lines.every((line) => full.includes(line)), lines.filter((line) => !full.includes(line)).join('\n'))
  }

  // ── 3. 完整示例 ─────────────────────────────────────────────
  report.section('场景 A · 阶段 3 完整示例（model.md、data-provider.md、customization.md）')
  writeExamples(dir, [
    ['model.md', 'model/supplier/model.ts'],
    ['model.md', 'model/supplier/view/audit.ts'],
    ['model.md', 'model/supplier/project/north.ts'],
    ['data-provider.md', 'app/api/supplier.ts'],
    ['customization.md', 'app/main.ts'],
    ['customization.md', 'app/widgets/star-picker.vue'],
    ['customization.md', 'app/panels/supplier-note.vue'],
    ['customization.md', 'app/panels/supplier-notes.vue'],
    ['customization.md', 'model/supplier-overview/model.ts'],
    ['customization.md', 'app/pages/supplier-overview.vue'],
  ])
  const full = sandboxed('vsa check（完整示例）', 'npx', ['vsa', 'check'])
  report.check('vsa check：两个资源，项目覆盖也检查了', /2 个资源（供应商概览、供应商）.*项目覆盖 north 均已检查/.test(full.out), full.out)
  sandboxed('vue-tsc 类型检查（完整示例）', 'npx', ['vue-tsc', '--noEmit'])
  sandboxed('vsa build（完整示例）', 'npx', ['vsa', 'build'])
  checkDist(report, dir, '完整示例')

  // 文档里的诊断样例要与真实输出一致：把城市的联动改成写错的字段名。
  const modelFile = path.join(dir, 'model/supplier/model.ts')
  const model = readFileSync(modelFile, 'utf8')
  if (!model.includes("dependsOn: ['region']")) throw new Error('完整模型里没有找到 dependsOn: [\'region\']，无法制造诊断样例')
  try {
    write(dir, 'model/supplier/model.ts', model.replace("dependsOn: ['region']", "dependsOn: ['regin']"))
    const broken = sandboxed('模型写错时 vsa check 以非零状态退出', 'npx', ['vsa', 'check'], { expect: 1 })
    const sample = /```text\n(\[VSA_E_UNKNOWN_REF\][\s\S]*?)```/.exec(readFileSync(path.join(repo, 'docs', 'model.md'), 'utf8'))?.[1]?.trim()
    report.check('vsa check 的诊断与 model.md 里的样例逐字一致', sample !== undefined && sample.length > 0 && broken.out.includes(sample), `${sample ?? '文档里没有样例'}\n\n实际：\n${broken.out}`)
    const stopped = sandboxed('模型写错时 vsa build 停止构建', 'npx', ['vsa', 'build'], { expect: 1 })
    report.check('vsa build 说明构建已停止', /构建已停止/.test(stopped.out), stopped.out)
  } finally {
    write(dir, 'model/supplier/model.ts', model)
  }
  // 面板没有注册：模型与配置能通过 vsa check，问题在浏览器启动时报告（接线错误只在挂载时才能发现）。
  const mainFile = path.join(dir, 'app/main.ts')
  const main = readFileSync(mainFile, 'utf8')
  write(dir, 'app/main.ts', main.replace("panels: { 'supplier-note': SupplierNotePanel, 'supplier-notes': SupplierNotesPanel },", ''))
  const passes = sandboxed('面板没有注册时 vsa check 仍然通过（接线错误只在浏览器里报告）', 'npx', ['vsa', 'check'])
  report.check('vsa check 通过', passes.ok)
  sandboxed('vsa build（面板没有注册）', 'npx', ['vsa', 'build'])
  await withPreview(report, dir, { backendPort: ports.mock, previewPort: ports.previewFull }, async ({ base }) => {
    const s = await openPage(report)
    try {
      await s.page.goto(base)
      await s.page.getByRole('heading', { name: '后台没有启动：发现 2 处定义错误' }).waitFor()
      const items = await s.page.locator('.vsa-diag__item').allInnerTexts()
      report.check('浏览器诊断页列出没有注册的动作面板与侧列', items.length === 2 && items.every((item) => item.includes('VSA_E_PANEL_NOT_FOUND') && item.includes('在 createAdminApp({ panels')), items.join('\n---\n'))
      report.check('诊断页的控制台输出与页面一致', s.errors.some((line) => line.includes('VSA_E_PANEL_NOT_FOUND') && line.includes('后台没有启动')), s.errors.join('\n'))
      const lead = await s.page.locator('.vsa-diag__lead').innerText()
      report.check('诊断页如实说明：模型与配置可以提前检查，控件与面板的注册只在页面里检查', lead.includes('控件与面板的注册只在页面启动时检查') && !lead.includes('同样的检查'), lead)
      if (shots.diagnostics) await s.shot(shots.diagnostics)
    } finally {
      await s.browser.close().catch(() => undefined)
    }
  })
  write(dir, 'app/main.ts', main)
  sandboxed('vsa build（完整示例，修正后）', 'npx', ['vsa', 'build'])

  await withPreview(report, dir, { backendPort: ports.mock, previewPort: ports.previewFull }, (ctx) => adminSuite(report, { ...ctx, label: '对接已有后端', shots }))

  // ── 4. 项目覆盖 ─────────────────────────────────────────────
  report.section('场景 A · 阶段 4 项目覆盖')
  writeExamples(dir, [['model.md', 'config/config.default.ts']])
  const north = sandboxed('vsa check（选用 north 项目）', 'npx', ['vsa', 'check'])
  report.check('vsa check 指出当前项目', /当前项目 north/.test(north.out), north.out)
  sandboxed('vsa build（north 项目）', 'npx', ['vsa', 'build'])
  try {
    await withPreview(report, dir, { backendPort: ports.mock, previewPort: ports.previewProject }, (ctx) => projectBrowser(report, ctx))
  } finally {
    // 无论这一步结果如何都恢复基础配置：后面的全栈场景用的是这份产物。
    writeExamples(dir, [['getting-started.md', 'config/config.default.ts']])
    sandboxed('vsa build（恢复基础配置，供全栈对接使用）', 'npx', ['vsa', 'build'])
  }

  await runCli(report, { work, dir, tgz })
}

/** vsa 命令行的行为与 getting-started.md 的命令表一致。 */
async function runCli(report, { work, dir, tgz }) {
  report.section('vsa 命令与错误提示')
  const so = sandboxOptions()
  const inDir = (name, args, options = {}) => report.run(name, 'npx', ['vsa', ...args], { cwd: dir, ...so, ...options })
  const help = inDir('vsa --help', ['--help'])
  const flat = help.out.replaceAll('\n', ' ').replaceAll(/\s+/g, ' ')
  report.check('帮助列出四个命令与四个选项', /dev .*check .*build .*preview/.test(flat) && ['--port', '--host', '--root', '--api'].every((flag) => help.out.includes(flag)), help.out)
  inDir('不带命令时显示帮助并以 1 退出', [], { expect: 1 })
  const unknown = inDir('未知命令', ['nope'], { expect: 1 })
  report.check('未知命令给出帮助', /未知命令 "nope"/.test(unknown.out))
  report.run('vsa check --root 指定项目目录', 'npx', ['--prefix', dir, 'vsa', 'check', '--root', dir], { cwd: work, ...so })
  const port = inDir('--port 不是端口', ['dev', '--port', 'abc'], { expect: 1 })
  report.check('--port 非法时给出说明', /--port 必须是 1–65535 的整数/.test(port.out))
  const api = inDir('--api 不是地址', ['dev', '--api', 'foo'], { expect: 1 })
  report.check('--api 非法时给出说明', /--api 必须是完整地址/.test(api.out))
  write(dir, 'index.html', '<!doctype html>')
  const html = inDir('项目里存在 index.html', ['build'], { expect: 1 })
  report.check('存在 index.html 时说明模板由框架提供', /index.html，但页面模板由框架提供/.test(html.out))
  rmSync(path.join(dir, 'index.html'))

  // 缺少可选依赖：命令启动前一次列出全部缺口（E03）。
  const missing = path.join(work, 'cli-missing-deps')
  write(missing, 'package.json', JSON.stringify({ name: 'missing-deps', private: true, type: 'module', dependencies: { [PKG]: `file:./vendor/${TGZ_NAME}`, vue: '3.5.47', 'vue-router': '4.6.5' }, devDependencies: { vite: '8.4.3', '@vitejs/plugin-vue': '6.1.1' } }, null, 2))
  mkdirSync(path.join(missing, 'vendor'))
  cpSync(tgz, path.join(missing, 'vendor', TGZ_NAME))
  writeExamples(missing, [
    ['getting-started.md', 'tsconfig.json'],
    ['getting-started.md', 'config/config.default.ts'],
    ['getting-started.md', 'app/main.ts'],
    ['getting-started.md', 'model/supplier/model.ts'],
    ['getting-started.md', 'app/api/supplier.ts'],
  ])
  report.run('安装（不装 element-plus）', 'npm', ['install', '--no-audit', '--no-fund'], { cwd: missing, ...so })
  report.check('依赖树里确实没有 element-plus', !existsSync(path.join(missing, 'node_modules', 'element-plus')))
  const check = report.run('缺 UI 库时 vsa check 仍可运行（只需要 vite）', 'npx', ['vsa', 'check'], { cwd: missing, ...so })
  report.check('vsa check 报告 1 个资源', /1 个资源（供应商）/.test(check.out), check.out)
  const build = report.run('缺 element-plus 时 vsa build 失败', 'npx', ['vsa', 'build'], { cwd: missing, ...so, expect: 1 })
  report.check('错误指明缺少的包、需要它的入口与安装命令', /element-plus@[\^0-9.]+（@lh199\.123\/vue-schema-admin\/pages 需要）/.test(build.out) && /npm install (vue|element-plus|vue-router)/.test(build.out), build.out)
  const preview = report.run('没有 dist 时 vsa preview 失败', 'npx', ['vsa', 'preview'], { cwd: missing, ...so, expect: 1 })
  report.check('提示先运行 vsa build', /没有找到 dist\/index\.html，请先运行 vsa build/.test(preview.out))

  const bare = path.join(work, 'cli-no-vite')
  write(bare, 'package.json', JSON.stringify({ name: 'no-vite', private: true, type: 'module', dependencies: { [PKG]: `file:./vendor/${TGZ_NAME}` } }, null, 2))
  mkdirSync(path.join(bare, 'vendor'))
  cpSync(tgz, path.join(bare, 'vendor', TGZ_NAME))
  report.run('只安装框架', 'npm', ['install', '--no-audit', '--no-fund'], { cwd: bare, ...so })
  const dev = report.run('没有 vite 时 vsa dev 失败', 'npx', ['vsa', 'dev'], { cwd: bare, ...so, expect: 1 })
  report.check('一次列出全部缺口：vite、插件、三个运行库', ['vite@', '@vitejs/plugin-vue@', 'vue@', 'vue-router@', 'element-plus@'].every((name) => dev.out.includes(name)) && /npm install -D/.test(dev.out), dev.out)
  const noCheck = report.run('没有 vite 时 vsa check 失败', 'npx', ['vsa', 'check'], { cwd: bare, ...so, expect: 1 })
  report.check('指明 vite 由 vsa check 需要', /vite@.*（vsa check 需要）/.test(noCheck.out), noCheck.out)
}
