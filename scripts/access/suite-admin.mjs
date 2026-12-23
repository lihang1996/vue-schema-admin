/**
 * 供应商后台的浏览器验收：在一个已经构建好的 `vsa preview` 上走完查询、筛选、新建、编辑、冲突、详情、
 * 动作、面板、删除、权限裁剪与工作区切换。同一套流程分别对接“已有后端”（mock）与可选 Fastify 服务端。
 *
 * 页面上的文字与控件按公开文档的示例模型书写；这里不访问框架内部实现，只用用户能看到的结构与可访问名称。
 */
import { http, openPage, waitUntil } from './browser.mjs'

const PASSWORD = 'demo'
const SUPPLIERS = '/api/suppliers'

const listCount = (page) => page.locator('.vsa-list__count').innerText()
const dialog = (page) => page.getByRole('dialog')
const rowOf = (page, id) => page.locator('tbody tr', { hasText: id })
const lastWrite = (requests, method, part) => requests.filter((r) => r.method === method && r.url.includes(part)).at(-1)

async function login(page, base, username, next = '') {
  await page.goto(`${base}login.html${next}`)
  await page.fill('input[name="username"]', username)
  await page.fill('input[name="password"]', PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => url.pathname.startsWith('/admin/') && !url.pathname.endsWith('login.html'))
}

async function openList(page, base) {
  await page.goto(`${base}suppliers`)
  await page.locator('h1.vsa-list__title', { hasText: '供应商' }).waitFor()
  // 宽屏是表格行，手机宽度是卡片；两种布局都等到第一条记录。
  await page.locator('tbody tr, li.vsa-card', { hasText: 'S-001' }).first().waitFor()
}

async function openFilters(page) {
  if ((await page.locator('.vsa-list__toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('.vsa-list__toggle').click()
  await page.getByRole('search', { name: '筛选条件' }).waitFor()
}

/** 按供应商名称筛选，用来把不在第 1 页的记录找出来。 */
async function filterName(page, keyword) {
  await openFilters(page)
  await page.getByRole('search', { name: '筛选条件' }).getByLabel('供应商名称').fill(keyword)
  await page.getByRole('button', { name: '查询' }).click()
}

/** 退出登录：清掉令牌后回到列表，应当停在“请先登录”。 */
async function logout(page, base) {
  await page.evaluate(() => sessionStorage.clear())
  await page.goto(`${base}suppliers`)
  await page.getByText('请先登录').waitFor()
}

export async function adminSuite(report, { base, api, label, shots = {} }) {
  const session = await openPage(report)
  const { page, requests } = session
  const account = await http('POST', `${api}api/login`, { body: { username: 'admin', password: PASSWORD } })
  const admin = { authorization: `Bearer ${account.json.token ?? ''}`, 'x-vsa-workspace': 'east' }
  let created

  try {
    // ── 登录与默认页 ───────────────────────────────────────────
    await page.goto(`${base}suppliers`)
    await page.getByText('请先登录').waitFor()
    report.check(`${label}：未登录时不请求业务数据，显示“请先登录”`, requests.filter((r) => r.url.includes(SUPPLIERS)).length === 0)
    await page.getByRole('button', { name: '去登录' }).click()
    await page.waitForURL((url) => url.pathname.endsWith('/admin/login.html'))
    report.check(`${label}：“去登录”跳到宿主登录页并带上回跳地址`, page.url().includes('next='), page.url())
    await login(page, base, 'admin')
    await page.getByRole('heading', { name: '供应商概览', level: 1 }).waitFor()
    report.check(`${label}：登录后进入第一个菜单，自定义页面渲染`, (await page.locator('.overview__stat').first().innerText()).includes('43'))
    await page.locator('nav[aria-label="主导航"] a[aria-label="供应商"]').click()
    await page.locator('h1.vsa-list__title', { hasText: '供应商' }).waitFor()
    await page.locator('tbody tr', { hasText: 'S-001' }).waitFor()
    // 首列是批量选择框（没有文字），末列是行内动作。
    report.check(`${label}：列表显示总数与页数，列与模型一致`, (await listCount(page)) === '共 43 条' && (await page.locator('th').allInnerTexts()).join('|') === '|编号|供应商名称|地区|城市|供应商等级|年合作金额|状态|合作开始日期|备注数|操作', (await page.locator('th').allInnerTexts()).join('|'))
    const first = lastWrite(requests, 'GET', SUPPLIERS)
    report.check(`${label}：列表请求带页码、页长与主键排序`, first !== undefined && /[?&]page=1&pageSize=20/.test(first.url) && /[?&]sort=id\.asc/.test(first.url), first?.url)
    report.check(`${label}：写读请求都带工作区请求头`, first?.headers['x-vsa-workspace'] === 'east')
    if (shots.list) await session.shot(shots.list)

    // ── 筛选 ───────────────────────────────────────────────────
    await openFilters(page)
    await page.getByRole('search', { name: '筛选条件' }).getByLabel('供应商名称').fill('云杉')
    await page.getByRole('button', { name: '查询' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 1 条')
    report.check(`${label}：文本筛选（contains）`, (await listCount(page)) === '共 1 条' && page.url().includes('f.name='), page.url())
    await page.getByRole('button', { name: '重置' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 43 条')

    await page.getByRole('search', { name: '筛选条件' }).getByLabel('联系人', { exact: true }).fill('联系人2')
    await page.getByRole('button', { name: '查询' }).click()
    await waitUntil(async () => /contact=/.test(lastWrite(requests, 'GET', SUPPLIERS)?.url ?? ''))
    const sensitive = lastWrite(requests, 'GET', SUPPLIERS)
    report.check(`${label}：敏感条件随请求发出，但不写进地址栏`, /[?&]contact=/.test(sensitive.url) && !page.url().includes('f.contact'), `${sensitive.url}\n${page.url()}`)
    await page.getByRole('button', { name: '重置' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 43 条')

    // 金额输入 10000 按两位小数换算成最小单位 1000000，随请求发出的是最小单位。
    await page.getByRole('search', { name: '筛选条件' }).getByLabel('年合作金额起点').fill('10000')
    await page.getByRole('button', { name: '查询' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 7 条')
    report.check(`${label}：金额区间筛选（between），起点输入框按可访问名称定位`, /[?&]minAmount=1000000/.test(lastWrite(requests, 'GET', SUPPLIERS).url) && page.url().includes('f.annualAmount=1000000~'), lastWrite(requests, 'GET', SUPPLIERS).url)
    await page.getByRole('button', { name: '重置' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 43 条')

    // 自定义控件只用于表单：筛选栏里“供应商等级”是内置的整数输入框。
    await page.getByRole('search', { name: '筛选条件' }).getByLabel('供应商等级').fill('5')
    await page.getByRole('button', { name: '查询' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 8 条')
    report.check(`${label}：整数筛选（eq）`, /[?&]level=5/.test(lastWrite(requests, 'GET', SUPPLIERS).url))
    await page.getByRole('button', { name: '重置' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 43 条')

    await page.getByRole('search', { name: '筛选条件' }).getByLabel('地区', { exact: true }).selectOption({ label: '华东' })
    await page.getByRole('button', { name: '查询' }).click()
    await waitUntil(async () => (await listCount(page)) === '共 15 条')
    report.check(`${label}：枚举单选筛选（eq）`, /[?&]region=east/.test(lastWrite(requests, 'GET', SUPPLIERS).url) && page.url().includes('f.region=east'), lastWrite(requests, 'GET', SUPPLIERS).url)
    // 多选的复选框藏在 label 里，用户点到的是 label 上的文字。
    await page.getByRole('search', { name: '筛选条件' }).locator('label.vsa-choice', { hasText: '已停用' }).click()
    await page.getByRole('button', { name: '查询' }).click()
    await page.getByText('没有符合条件的供应商').waitFor()
    report.check(`${label}：多选筛选与“没有匹配”状态`, /[?&]status=inactive/.test(lastWrite(requests, 'GET', SUPPLIERS).url) && page.url().includes('f.status=inactive'))
    await page.getByRole('button', { name: '清除筛选' }).last().click()
    await waitUntil(async () => (await listCount(page)) === '共 43 条')

    // ── 排序、翻页、视图 ────────────────────────────────────────
    await page.getByRole('button', { name: /^年合作金额，/ }).click()
    await waitUntil(async () => page.url().includes('sort=annualAmount.asc'))
    report.check(`${label}：点击表头排序，条件写进地址栏`, /[?&]sort=annualAmount\.asc%2Cid\.asc|sort=annualAmount\.asc,id\.asc/.test(lastWrite(requests, 'GET', SUPPLIERS).url), lastWrite(requests, 'GET', SUPPLIERS).url)
    await page.getByRole('button', { name: '第 3 页' }).click()
    await waitUntil(async () => (await page.locator('.vsa-list__foot').innerText()).includes('41–43 条'))
    report.check(`${label}：翻到第 3 页`, /[?&]page=3/.test(lastWrite(requests, 'GET', SUPPLIERS).url))
    await page.getByRole('tab', { name: /资质复核/ }).click()
    await page.getByRole('heading', { name: '供应商', level: 1 }).waitFor()
    // 等行内动作渲染出来再数，避免数到骨架屏。
    await page.locator('tbody tr .vsa-row-action').first().waitFor()
    report.check(`${label}：视图页签只保留子集的列与动作`, (await page.locator('th').allInnerTexts()).join('|') === '编号|供应商名称|供应商等级|年合作金额|状态|操作' && (await page.getByRole('button', { name: /^编辑 / }).count()) === 0 && (await page.getByRole('button', { name: /^停用 / }).count()) > 0, (await page.locator('th').allInnerTexts()).join('|'))
    await page.getByRole('tab', { name: /^供应商/ }).click()
    await waitUntil(async () => (await page.getByRole('button', { name: '新建供应商' }).count()) === 1)

    // ── 新建 ───────────────────────────────────────────────────
    await page.getByRole('button', { name: '新建供应商' }).click()
    await dialog(page).getByRole('heading', { name: '新建供应商' }).waitFor()
    await dialog(page).getByRole('button', { name: '新建', exact: true }).click()
    await dialog(page).getByText(/处需要修改/).waitFor()
    report.check(`${label}：空表单提交时汇总错误并定位到第一个字段`, (await dialog(page).locator('.vsa-field__error').allInnerTexts()).join('|') === '供应商名称必填|联系人必填|联系电话必填|地区必填|城市必填|年合作金额必填' && (await page.evaluate(() => document.activeElement?.id)).endsWith('-name'), (await dialog(page).locator('.vsa-field__error').allInnerTexts()).join('|'))
    await dialog(page).getByLabel('供应商名称').fill('测试供应商甲')
    await dialog(page).getByLabel('联系人').fill('张三')
    await dialog(page).getByLabel('联系电话').fill('123')
    await dialog(page).getByLabel('联系电话').blur()
    await dialog(page).getByText('请填写 11 位手机号').waitFor()
    report.check(`${label}：正则规则与自定义提示`, true)
    await dialog(page).getByLabel('联系电话').fill('13900001111')
    await dialog(page).getByLabel('地区').selectOption({ label: '华东' })
    await dialog(page).getByLabel('城市').locator('option', { hasText: '上海' }).waitFor({ state: 'attached' })
    await dialog(page).getByLabel('城市').selectOption({ label: '上海' })
    await dialog(page).getByRole('radio', { name: '4 星', exact: true }).click()
    await dialog(page).getByLabel('年合作金额').fill('1280.5')
    if (shots.create) await session.shot(shots.create)
    await dialog(page).getByRole('button', { name: '新建', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByText('已新建供应商').waitFor()
    const create = lastWrite(requests, 'POST', SUPPLIERS)
    const body = JSON.parse(create?.body ?? '{}')
    report.check(`${label}：新建只提交可写字段，金额存为最小单位，自定义控件的值被提交`, JSON.stringify(body) === JSON.stringify({ name: '测试供应商甲', contact: '张三', phone: '13900001111', region: 'east', city: '上海', level: 4, annualAmount: 128050 }), create?.body)
    report.check(`${label}：写入带操作标识`, typeof create?.headers['x-operation-id'] === 'string' && create.headers['x-operation-id'].startsWith('op_'))
    await waitUntil(async () => (await listCount(page)) === '共 44 条')
    created = (await http('GET', `${api}api/suppliers?keyword=${encodeURIComponent('测试供应商甲')}`, { headers: admin })).json.data.items[0]

    // ── 编辑 ───────────────────────────────────────────────────
    // 新记录排在第 3 页末尾，用名称筛选把它找出来。
    await filterName(page, '测试供应商甲')
    await rowOf(page, created.id).waitFor()
    await rowOf(page, created.id).getByRole('button', { name: '编辑 测试供应商甲' }).click()
    await dialog(page).getByRole('heading', { name: '测试供应商甲' }).waitFor()
    report.check(`${label}：编辑抽屉回读记录与版本`, (await dialog(page).locator('.vsa-overlay__eyebrow').innerText()) === `${created.id} · 版本 1` && (await dialog(page).getByLabel('年合作金额').inputValue()) === '1280.50', await dialog(page).locator('.vsa-overlay__eyebrow').innerText())
    await dialog(page).getByLabel('供应商名称').fill('测试供应商甲（改）')
    await dialog(page).getByRole('button', { name: '保存', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    // 提示里用的是打开抽屉时读到的名称，不是改后的名称。
    await page.getByText('已保存「测试供应商甲」').waitFor()
    const patch = JSON.parse(lastWrite(requests, 'PATCH', SUPPLIERS)?.body ?? '{}')
    report.check(`${label}：编辑只提交改过的字段与版本`, JSON.stringify(patch) === JSON.stringify({ name: '测试供应商甲（改）', version: 1 }), JSON.stringify(patch))

    // ── 版本冲突 ───────────────────────────────────────────────
    await openList(page, base)
    await rowOf(page, 'S-002').getByRole('button', { name: /^编辑 / }).click()
    await dialog(page).getByRole('button', { name: '保存', exact: true }).waitFor()
    await waitUntil(async () => (await dialog(page).locator('.vsa-overlay__eyebrow').innerText()).includes('版本 1'))
    const bumped = await http('PATCH', `${api}api/suppliers/S-002`, { headers: admin, body: { contact: '被别人改过', version: 1 } })
    report.check(`${label}：准备冲突（抽屉打开后，另一会话先改了 S-002）`, bumped.status === 200)
    await dialog(page).getByLabel('联系人').fill('我的修改')
    await dialog(page).getByRole('button', { name: '保存', exact: true }).click()
    await dialog(page).getByText(/这条记录已被他人修改（现为版本 2）/).waitFor()
    if (shots.conflict) await session.shot(shots.conflict)
    report.check(`${label}：版本冲突保留草稿并重新读取最新记录`, (await dialog(page).getByLabel('联系人').inputValue()) === '我的修改' && (await dialog(page).locator('.vsa-form__conflict').innerText()).includes('被别人改过'))
    await dialog(page).getByRole('button', { name: '基于版本 2 保存' }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    report.check(`${label}：基于最新版本保存`, JSON.stringify(JSON.parse(lastWrite(requests, 'PATCH', SUPPLIERS)?.body ?? '{}')) === JSON.stringify({ contact: '我的修改', version: 2 }))

    // ── 详情与侧列 ─────────────────────────────────────────────
    await rowOf(page, 'S-001').locator('.vsa-table__open').click()
    await page.getByRole('heading', { name: '华东云杉商贸', level: 1 }).waitFor()
    report.check(`${label}：点击名称进入详情，按模型分组`, page.url().endsWith('/admin/suppliers/S-001') && (await page.locator('.vsa-detail__card-title').allInnerTexts()).join('|') === '基本信息|联系方式|合作情况', page.url())
    await page.getByText('还没有备注。').waitFor()
    if (shots.detail) await session.shot(shots.detail)

    // ── 动作面板 ───────────────────────────────────────────────
    await openList(page, base)
    await rowOf(page, 'S-001').getByRole('button', { name: '添加备注 华东云杉商贸' }).click()
    await dialog(page).getByText('给「华东云杉商贸」添加备注').waitFor()
    report.check(`${label}：动作面板打开并读到最新记录，未填写时不能提交`, await dialog(page).getByRole('button', { name: '添加备注', exact: true }).isDisabled())
    await dialog(page).getByLabel('备注内容').fill('已确认新的结算账号')
    await dialog(page).getByRole('button', { name: '添加备注', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByText(/已为「华东云杉商贸」添加备注/).waitFor()
    const noteColumn = (await page.locator('th').allInnerTexts()).indexOf('备注数')
    report.check(`${label}：面板提交后关闭、提示并刷新列表`, JSON.stringify(JSON.parse(lastWrite(requests, 'POST', '/notes')?.body ?? '{}')) === JSON.stringify({ content: '已确认新的结算账号' }) && (await rowOf(page, 'S-001').locator('td').nth(noteColumn).innerText()).trim() === '1', `请求：${lastWrite(requests, 'POST', '/notes')?.body ?? ''}；备注数单元格：${await rowOf(page, 'S-001').locator('td').nth(noteColumn).innerText()}`)
    await rowOf(page, 'S-001').locator('.vsa-table__open').click()
    await page.locator('.vsa-detail__aside').getByText('已确认新的结算账号').waitFor()
    report.check(`${label}：详情侧列显示备注`, true)

    // ── 行内动作与批量动作 ─────────────────────────────────────
    await openList(page, base)
    await rowOf(page, 'S-003').getByRole('button', { name: /^停用 / }).click()
    await dialog(page).getByText('停用后不能下新的采购单，可以随时重新启用。').waitFor()
    report.check(`${label}：危险动作先确认，初始焦点在“取消”`, (await page.evaluate(() => document.activeElement?.textContent?.trim())) === '取消')
    await dialog(page).getByRole('button', { name: '确认停用' }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByText('已停用「华东合作供应商 3」').waitFor()
    report.check(`${label}：行动作带版本提交并刷新`, JSON.stringify(JSON.parse(lastWrite(requests, 'POST', '/status')?.body ?? '{}')) === JSON.stringify({ status: 'inactive', version: 1 }))

    await openFilters(page)
    await page.getByRole('search', { name: '筛选条件' }).locator('label.vsa-choice', { hasText: '已停用' }).click()
    await page.getByRole('button', { name: '查询' }).click()
    await page.getByRole('checkbox', { name: '选择 S-003' }).waitFor()
    // 选两行才是真正的批量路径；只选一行时确认框按单条记录命名。
    await page.getByRole('checkbox', { name: '选择 S-003' }).check()
    await page.getByRole('checkbox', { name: '选择 S-006' }).check()
    await page.getByRole('button', { name: '启用', exact: true }).click()
    await dialog(page).getByRole('button', { name: '确认启用 2 项' }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByText('「启用」成功 2 项').waitFor()
    report.check(`${label}：批量动作逐条执行并汇总结果`, lastWrite(requests, 'POST', '/status')?.url !== undefined)
    await page.getByRole('button', { name: '清除筛选' }).last().click()

    // ── 删除 ───────────────────────────────────────────────────
    await openList(page, base)
    await filterName(page, '测试供应商甲（改）')
    await rowOf(page, created.id).waitFor()
    await rowOf(page, created.id).getByRole('button', { name: /^删除 / }).click()
    await dialog(page).getByRole('button', { name: '确认删除' }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByText('没有符合条件的供应商').waitFor()
    const removed = lastWrite(requests, 'DELETE', SUPPLIERS)
    const gone = await http('GET', `${api}api/suppliers/${created.id}`, { headers: admin })
    report.check(`${label}：删除返回 204，列表与接口一致`, removed !== undefined && gone.status === 404)
    await page.getByRole('button', { name: '清除筛选' }).last().click()
    await waitUntil(async () => (await listCount(page)) === '共 43 条')

    // ── 工作区切换 ─────────────────────────────────────────────
    await page.getByLabel('工作区').selectOption('north')
    await page.getByText('华北云杉商贸').waitFor()
    const north = requests.filter((r) => r.url.includes(SUPPLIERS)).at(-1)
    report.check(`${label}：切换工作区后按新工作区重新读取，旧数据不残留`, (await listCount(page)) === '共 12 条' && north?.headers['x-vsa-workspace'] === 'north' && (await page.getByText('华东云杉商贸').count()) === 0)
    await page.getByLabel('工作区').selectOption('east')
    await page.getByText('华东云杉商贸').waitFor()

    // ── 按身份裁剪 ─────────────────────────────────────────────
    await logout(page, base)
    await login(page, base, 'buyer')
    await openList(page, base)
    report.check(`${label}：buyer 没有删除入口，有新建与添加备注`, (await page.getByRole('button', { name: /^删除 / }).count()) === 0 && (await page.getByRole('button', { name: '新建供应商' }).count()) === 1 && (await page.getByRole('button', { name: /^添加备注 / }).count()) > 0)
    await rowOf(page, 'S-001').getByRole('button', { name: /^编辑 / }).click()
    await dialog(page).getByRole('button', { name: '保存', exact: true }).waitFor()
    // 底栏在读取记录时就已经渲染，要等表单里的只读说明出现。
    await dialog(page).getByText('只读：需要能力 supplier.amount.write').waitFor()
    report.check(`${label}：可读不可写的字段在编辑时只读并写明所需能力`, (await dialog(page).getByText('只读：需要能力 supplier.amount.write').count()) === 1)
    await dialog(page).getByRole('button', { name: '取消', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '新建供应商' }).click()
    await dialog(page).getByRole('button', { name: '新建', exact: true }).waitFor()
    report.check(`${label}：无权写的字段在新增时不出现`, (await dialog(page).locator('[data-field="annualAmount"]').count()) === 0)
    await dialog(page).getByRole('button', { name: '取消', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    const asBuyer = await http('POST', `${api}api/login`, { body: { username: 'buyer', password: PASSWORD } })
    const buyerHeaders = { authorization: `Bearer ${asBuyer.json.token ?? ''}`, 'x-vsa-workspace': 'east' }
    const forbidden = await http('DELETE', `${api}api/suppliers/S-004`, { headers: buyerHeaders })
    report.check(`${label}：前端没有的权限，直接调接口也被后端拒绝（403）`, forbidden.status === 403)

    await logout(page, base)
    await login(page, base, 'viewer')
    await openList(page, base)
    report.check(`${label}：viewer 只有只读列表`, (await page.getByRole('button', { name: '新建供应商' }).count()) === 0 && (await page.getByRole('button', { name: /^编辑 / }).count()) === 0 && (await page.getByRole('button', { name: /^停用 / }).count()) === 0 && (await page.getByRole('button', { name: /^添加备注 / }).count()) === 0)
    const asViewer = await http('POST', `${api}api/login`, { body: { username: 'viewer', password: PASSWORD } })
    const viewerWrite = await http('PATCH', `${api}api/suppliers/S-005`, { headers: { authorization: `Bearer ${asViewer.json.token ?? ''}`, 'x-vsa-workspace': 'east' }, body: { name: '越权', version: 1 } })
    report.check(`${label}：只读账号直接写入被后端拒绝（403）`, viewerWrite.status === 403)
    await page.goto(`${base}suppliers/S-001`)
    await page.getByRole('heading', { name: '华东云杉商贸', level: 1 }).waitFor()
    report.check(`${label}：viewer 的详情页没有编辑入口`, (await page.getByRole('button', { name: '编辑', exact: true }).count()) === 0)

    // 退出登录时的 401 与版本冲突测试里的 409 是预期的响应。
    await session.close({ expected: [/^http 401 /, /^http 409 /, /401/, /409/] })
  } finally {
    await session.browser.close().catch(() => undefined)
  }

  // ── 窄屏与暗色：生产产物在手机宽度和暗色主题下的表现 ─────────
  for (const [name, options, assert] of [
    ['narrow', { viewport: { width: 390, height: 844 } }, async (s) => report.check(`${label}：窄屏改为卡片列表并保留主操作`, (await s.page.locator('ul.vsa-cards').count()) === 1 && (await s.page.getByRole('button', { name: '新建供应商' }).isVisible()))],
    ['dark', { colorScheme: 'dark' }, async (s) => report.check(`${label}：跟随系统的暗色主题生效`, (await s.page.locator('.vsa-app').evaluate((el) => getComputedStyle(el).getPropertyValue('--vsa-bg').trim())) === '#161412')],
  ]) {
    const s = await openPage(report, options)
    try {
      await login(s.page, base, 'admin')
      await openList(s.page, base)
      await assert(s)
      if (shots[name]) await s.shot(shots[name])
    } finally {
      await s.close()
    }
  }
}
