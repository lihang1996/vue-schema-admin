/**
 * 场景 C：在已有的 Vue 系统里嵌入一页（embed.md）。宿主有自己的 Vite 配置、Element Plus 与 Vue Router 版本、
 * 请求封装、模拟单点登录与审批页。核对：宿主样式不变、offset/limit 映射、前导零编号、自定义控件、
 * 换号隔离与卸载后恢复。
 */
import { cpSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { TGZ_NAME } from './admin.mjs'
import { http, openPage, startProcess, waitUntil } from './browser.mjs'
import { globalRules } from './css.mjs'
import { assertIsolation, sandboxOptions, writeExamples } from './lib.mjs'

const FILES = ['package.json', 'tsconfig.json', 'index.html', 'vite.config.ts', 'mock-crm-api.ts', 'src/main.ts', 'src/api/http.ts', 'src/org.ts', 'src/model/customer.ts', 'src/widgets/org-picker.vue', 'src/pages/Customers.vue', 'src/App.vue']
/** 模拟接口里第 N 个客户的编号：前两个故意复用 00123 与 123，其余从 200 起。 */
const customerNo = (n) => ['00123', '123'][n - 1] ?? String(199 + n)

function boxed(command, args) {
  const so = sandboxOptions()
  return so.sandbox ? { command: 'sandbox-exec', args: ['-f', so.profile, command, ...args] } : { command, args }
}

export async function runCrm(report, { work, tgz, shots = {} }) {
  const dir = path.join(work, 'crm-host')
  writeExamples(
    dir,
    FILES.map((file) => ['embed.md', file]),
  )
  mkdirSync(path.join(dir, 'vendor'))
  cpSync(tgz, path.join(dir, 'vendor', TGZ_NAME))
  const so = sandboxOptions()
  const sandboxed = (name, command, args, options = {}) => report.run(name, command, args, { cwd: dir, ...so, ...options })

  report.section('场景 C · 嵌入已有的 Vue 系统')
  sandboxed('安装依赖', 'npm', ['install', '--no-audit', '--no-fund'])
  assertIsolation(report, dir, { forbidden: ['fastify'], required: ['vue', 'vue-router', 'element-plus', 'vite', '@vitejs/plugin-vue'], label: '嵌入宿主' })
  const installed = ['vue', 'vue-router', 'element-plus'].map((name) => `${name} ${JSON.parse(readFileSync(path.join(dir, 'node_modules', name, 'package.json'), 'utf8')).version}`)
  report.check('宿主沿用自己锁定的 UI 版本，不被框架替换', installed.join('|') === 'vue 3.5.47|vue-router 4.5.1|element-plus 2.11.7', installed.join('，'))
  // package.json 里的构建脚本是 vue-tsc --noEmit && vite build：skipLibCheck 保持为 false。
  const build = sandboxed('npm run build（类型检查 + 宿主自己的 Vite 配置）', 'npm', ['run', 'build'])
  report.check('构建没有无法解析的依赖', !/Failed to resolve|externalized for browser compatibility/.test(build.out), build.out.slice(-600))

  // 样式：框架样式随异步页面单独产出，里面不能有全局规则；宿主自己的样式是宿主的事。
  const assets = path.join(dir, 'dist/assets')
  const cssFiles = readdirSync(assets).filter((file) => file.endsWith('.css'))
  const frameworkCss = cssFiles.filter((file) => readFileSync(path.join(assets, file), 'utf8').includes('.vsa-app'))
  report.check('框架样式单独产出且限定在实例根节点', frameworkCss.length === 1 && globalRules(readFileSync(path.join(assets, frameworkCss[0] ?? ''), 'utf8')).length === 0, `样式文件：${cssFiles.join('、')}`)

  const port = 7309
  const base = `http://127.0.0.1:${String(port)}/`
  const preview = await startProcess(report, { name: 'npm run dev（宿主自己的开发服务）', ...boxed('npm', ['run', 'dev', '--', '--port', String(port), '--strictPort', '--host', '127.0.0.1']), cwd: dir, ready: /Local:/ })
  try {
    const anonymous = await http('GET', `${base}crm-api/customers?offset=0&limit=20`)
    report.check('HTTP：宿主接口没有凭证时 401', anonymous.status === 401, anonymous.text)
    const s = await openPage(report)
    const { page, requests } = s
    const shellStyle = () => page.locator('.top').evaluate((el) => ['color', 'backgroundColor', 'height', 'fontFamily'].map((key) => getComputedStyle(el)[key]).join('|'))
    const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
    const lists = () => requests.filter((r) => r.url.includes('/crm-api/customers?'))
    const patches = () => requests.filter((r) => r.method === 'PATCH')
    const row = (no) => page.locator('.vsa-app tbody tr').filter({ has: page.getByRole('cell', { name: no, exact: true }) })
    const openRow = async (no, name) => {
      await row(no).getByRole('button', { name, exact: true }).click()
      await page.getByRole('heading', { name, level: 1 }).waitFor()
      await page.locator('.vsa-detail__back').click()
    }
    const signIn = async (role, shown) => {
      await page.getByRole('button', { name: role }).click()
      await page.waitForFunction((text) => document.querySelector('.top span')?.textContent?.trim() === text, shown)
    }
    const search = () => page.getByRole('search', { name: '筛选条件' })
    const openFilters = async () => {
      if ((await page.locator('.vsa-list__toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('.vsa-list__toggle').click()
      await search().waitFor()
    }
    try {
      await page.goto(base)
      await page.getByRole('heading', { name: '客户通 CRM' }).waitFor()
      await signIn('华东销售', '华东销售')
      await page.getByRole('heading', { name: '客户跟进' }).waitFor()
      const before = await shellStyle()
      const schemeBefore = await scheme()
      // 嵌入页面是异步加载的：开发服务下是 /src/pages/Customers.vue，生产包是 Customers-xxxx.js。
      const chunks = () => requests.filter((r) => !r.url.includes('?') && /\/src\/pages\/Customers\.vue$|\/Customers-[\w-]+\.js$/.test(r.url))
      const chunkBefore = chunks().length
      await page.getByRole('link', { name: '客户管理' }).click()
      await row('00123').waitFor()
      report.check('CRM：进入客户管理之前没有加载嵌入页面的代码，进入后只加载一次', chunkBefore === 0 && chunks().length === 1, chunks().map((r) => r.url).join('\n'))
      report.check('CRM：分页映射为 offset / limit，凭证由宿主客户端附加', /offset=0&limit=20&name=$/.test(lists()[0]?.url ?? '') && lists()[0]?.headers.authorization?.startsWith('Bearer '), lists()[0]?.url)
      report.check('CRM：宿主的顶栏样式在嵌入后不变', (await shellStyle()) === before && before.length > 0, `${before}\n${await shellStyle()}`)
      report.check('CRM：只渲染内容区，没有导航栏', (await page.locator('.vsa-rail').count()) === 0 && (await page.locator('.vsa-shell.is-embedded').count()) === 1)
      report.check('CRM：html 的 color-scheme 不被修改', (await scheme()) === schemeBefore, `${schemeBefore} → ${await scheme()}`)
      report.check('CRM：品牌色跟随宿主', (await page.locator('.vsa-app').evaluate((el) => getComputedStyle(el).getPropertyValue('--vsa-primary').trim())) === '#006b60')
      report.check('CRM：列表总数', (await page.locator('.vsa-list__count').innerText()) === '共 43 条')
      if (shots.customers) await s.shot(shots.customers)

      await openFilters()
      await search().getByLabel('客户名称').fill('合作客户')
      await page.getByRole('button', { name: '查询' }).click()
      await waitUntil(async () => lists().at(-1)?.url.includes(encodeURIComponent('合作客户')))
      await page.getByRole('button', { name: '第 2 页' }).click()
      await waitUntil(async () => /offset=20&limit=20&name=/.test(lists().at(-1)?.url ?? ''))
      report.check('CRM：筛选与翻页映射到宿主接口，状态写进 vsa.customers 参数', /offset=20&limit=20&name=%E5%90%88%E4%BD%9C%E5%AE%A2%E6%88%B7/.test(lists().at(-1)?.url ?? '') && new URL(page.url()).searchParams.get('vsa.customers') !== null, `${lists().at(-1)?.url}\n${page.url()}`)
      await search().getByLabel('客户名称').fill('')
      await page.getByRole('button', { name: '查询' }).click()
      await waitUntil(async () => /offset=0&limit=20&name=$/.test(lists().at(-1)?.url ?? ''))
      await page.getByRole('button', { name: '第 1 页' }).click()
      await row('00123').waitFor()

      // 前导零：00123 与 123 是两条不同的记录
      const detailsBefore = requests.filter((r) => /\/crm-api\/customers\/0*123$/.test(r.url)).length
      await openRow('00123', '华东 · 合作客户 1')
      await row('00123').waitFor()
      await openRow('123', '华东 · 合作客户 2')
      await row('00123').waitFor()
      const details = requests.filter((r) => /\/crm-api\/customers\/0*123$/.test(r.url)).map((r) => r.url)
      report.check('CRM：00123 与 123 打开的是两条记录', details.length === detailsBefore + 2 && details.includes(`${base}crm-api/customers/00123`) && details.includes(`${base}crm-api/customers/123`), details.join('\n'))

      // 自定义控件与宿主的审批流程
      await openFilters()
      await search().getByLabel('客户名称').fill('合作客户')
      await page.getByRole('button', { name: '查询' }).click()
      await waitUntil(async () => /offset=0&limit=20&name=%E5%90%88/.test(lists().at(-1)?.url ?? ''))
      await page.getByRole('button', { name: '第 2 页' }).click()
      await row(customerNo(33)).waitFor()
      await row(customerNo(33)).getByRole('button', { name: '申请转移 华东 · 合作客户 33' }).click()
      await page.getByRole('dialog').getByLabel('小组').waitFor()
      await page.getByRole('dialog').getByLabel('小组').selectOption({ label: '华南销售二组' })
      report.check('CRM：自定义控件切换小组时清空已选成员', (await page.getByRole('dialog').getByLabel('负责人').inputValue()) === '')
      await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click()
      await page.getByRole('dialog').getByText('负责人必填').waitFor()
      report.check('CRM：必填校验通过前不发请求', patches().length === 0)
      await page.getByRole('dialog').getByLabel('负责人').selectOption({ label: '沈遥' })
      await page.getByRole('dialog').getByText('负责人必填').waitFor({ state: 'hidden' })
      await page.getByRole('button', { name: '切换账号' }).evaluate((el) => el.click())
      await page.getByRole('button', { name: '继续编辑' }).click()
      report.check('CRM：取消换号保留待审批人', (await page.getByRole('dialog').getByLabel('负责人').inputValue()) === 'b1')
      if (shots.owner) await s.shot(shots.owner)
      await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click()
      await page.getByRole('heading', { name: '客户转移审批' }).waitFor()
      await page.getByText('林青 → 沈遥 · 待审批').waitFor()
      report.check('CRM：保存走宿主的请求客户端，只提交改过的字段与版本', patches().length === 1 && patches()[0]?.body === '{"owner":"b1","version":"1"}' && patches()[0]?.headers.authorization?.startsWith('Bearer '), patches()[0]?.body)
      await page.getByRole('button', { name: '返回客户列表' }).click()
      await row(customerNo(33)).waitFor()
      // 重新挂载后筛选面板默认收起，但条件与页码都从地址栏恢复。
      await openFilters()
      report.check('CRM：从宿主页面返回后恢复筛选与页码', (await search().getByLabel('客户名称').inputValue()) === '合作客户' && lists().some((r) => /offset=20&limit=20&name=%E5%90%88/.test(r.url)) && (await page.locator('.vsa-list__foot').innerText()).includes('21–40 条'), `${lists().at(-1)?.url}\n${page.url()}`)

      // 卸载：回到宿主的工作台
      await page.getByRole('link', { name: '工作台' }).click()
      await page.getByRole('heading', { name: '客户跟进' }).waitFor()
      report.check('CRM：离开后实例根节点清除，宿主外壳照常', (await page.locator('.vsa-app').count()) === 0 && (await shellStyle()) === before)
      const after = lists().length
      await page.waitForTimeout(500)
      report.check('CRM：卸载后不再有客户请求', lists().length === after)

      // 换账号：只读账号看不到上一个账号的数据，也没有写入入口
      await page.getByRole('button', { name: '切换账号' }).click()
      await signIn('华南外包（只读）', '华南外包')
      await page.getByRole('heading', { name: '客户跟进' }).waitFor()
      await page.getByRole('link', { name: '客户管理' }).click()
      await row('00123').waitFor()
      report.check('CRM：换号后只显示新账号的数据', (await page.locator('.vsa-app').getByText('华东 ·', { exact: false }).count()) === 0 && (await page.locator('.vsa-app').getByText('华南 · 合作客户 1', { exact: true }).count()) === 1)
      report.check('CRM：只读账号没有写入入口', (await page.getByRole('button', { name: /^申请转移 / }).count()) === 0)
      await row('00123').getByRole('button', { name: '华南 · 合作客户 1', exact: true }).click()
      await page.getByRole('heading', { name: '华南 · 合作客户 1', level: 1 }).waitFor()
      report.check('CRM：只读账号的详情页没有编辑按钮', (await page.getByRole('button', { name: /^(编辑|申请转移)$/ }).count()) === 0)
      await s.close()
    } catch (error) {
      // 中断时留下页面地址、可见文字与请求，便于定位是文档、宿主还是框架的问题。
      report.note(`中断时的页面：${page.url()}`)
      report.note(`可见文字：${(await page.locator('body').innerText().catch(() => '')).slice(-400).replaceAll('\n', ' | ')}`)
      report.note(`最近的请求：${requests.slice(-6).map((r) => `${r.method} ${r.url}`).join(' ; ')}`)
      throw error
    } finally {
      await s.browser.close().catch(() => undefined)
    }

    // 服务端同样拒绝只读账号的写入
    const guest = await http('POST', `${base}crm-api/session?role=guest`)
    const denied = await http('PATCH', `${base}crm-api/customers/00123`, { headers: { authorization: `Bearer ${guest.json?.key ?? ''}` }, body: { owner: 'a2', version: '1' } })
    report.check('HTTP：只读账号直接写入 403', denied.status === 403, denied.text)
  } finally {
    await preview.stop()
  }
}
