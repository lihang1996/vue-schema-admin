# 接入已有后端

[返回 README](../README.md) · [快速开始](getting-started.md) · [数据提供器](data-provider.md) · [可选服务端](server.md)

框架不要求后端使用某种语言或框架。Java、Go、Python 或 Node 写的服务都可以，只要浏览器能通过 HTTP 访问，并在数据提供器里把接口翻译成框架的契约。本文说明后端需要配合的事情，并给出一个本地联调用的最小接口。

## 框架与后端之间发生了什么

```text
页面（框架生成）
  → 数据提供器 app/api/<键>.ts（业务编写，翻译参数与返回）
  → 请求客户端（框架：凭证、请求标识、超时、取消、错误分类）
  → HTTP
  → 后端（业务已有：鉴权、数据范围、事务、持久化）
```

地址、参数名与返回结构只出现在数据提供器里。后端不需要为框架改动协议，常见差异都在提供器里转换：

| 后端的写法 | 在提供器里怎么处理 |
| --- | --- |
| 返回 `{ data: { items, total } }` 而不是 `{ rows, total }` | `return { rows: body.data.items, total: body.data.total }` |
| 用 `offset` / `limit` 分页 | `query: { offset: (page - 1) * pageSize, limit: pageSize }` |
| 用 `keyword` 而不是按字段筛选 | 遍历 `filters`，把 `contains` 条件写成 `keyword` |
| 只能“上一页 / 下一页”，没有总数 | `total: null`，并返回 `next` 游标 |
| 金额用元的字符串 | 在提供器里换成最小单位的整数 |
| 响应头里有版本号 | `getOne` 返回 `{ record, version }` |

## 后端需要配合的几件事

| 事项 | 约定 | 不这样做会怎样 |
| --- | --- | --- |
| 身份 | 从请求头读取凭证，例如 `Authorization: Bearer <token>`；未登录返回 `401` | 会话来源的 `headers()` 负责附加凭证，后端按自己的方式校验 |
| 数据范围 | 每次读写都按真实身份限定范围，工作区、部门等上下文由提供器随请求带上 | 前端的权限裁剪只决定“看得到什么”，不能代替后端鉴权 |
| 写入去重 | 框架为每次写入生成操作标识，放在请求头 `x-operation-id`，提供器可以通过 `ctx.operation` 读到 | 相同标识的重复请求应只生效一次；超时或断网后框架不会自动重放，业务按标识核实 |
| 请求追踪 | 请求头 `x-request-id` 原样写回响应头；错误响应里也带上 | 用户反馈问题时可以凭请求标识定位日志 |
| 版本冲突 | 记录带版本号；更新时版本不一致返回 `409` 或 `412` | 框架保留草稿并重新读取最新记录，提示用户核对 |
| 错误响应 | `{ "message": "面向用户的一句话", "fields": [{ "path": "字段名", "message": "原因" }] }` | `fields` 用来定位到表单字段；路径写请求体里的字段名 |
| 空响应 | 删除等接口返回 `204` 且不带正文 | 框架把 `204` 与空正文当作成功 |

HTTP 状态与框架分类的对应关系：

| 状态 | 分类 | 页面表现 |
| --- | --- | --- |
| `401` | `unauthorized` | 先尝试续期一次；仍未登录时清空页面并提示登录 |
| `403` | `forbidden` | 提示没有权限 |
| `404`、`410` | `not-found` | 详情页退出并刷新列表 |
| `409`、`412` | `conflict` | 保留草稿，重新读取最新记录并逐字段对比 |
| `400`、`422` | `validation` | 错误定位到表单字段 |
| `429` | `rate-limited` | 按 `retry-after` 提示等待 |
| `5xx`、超时、断网 | `server`、`timeout`、`network` | 读取可以重试；写入标记为“结果未知”，不自动重放 |

跨域：开发与预览时用 `vsa dev --api <接口地址>` 把 `apiBase` 下的请求转发给接口服务，页面与接口同源。生产环境由网关或后端配置 CORS，允许带上自定义请求头。

## 本地联调用的最小接口

下面的服务只用 Node 内置模块，模拟一套“已有后端”：有登录、两个工作区、供应商的增删改查、状态变更、备注与城市候选。它实现了[数据提供器](data-provider.md)与[身份与权限](auth.md)两篇文档里示例需要的全部接口，可以原样保存为 `mock-api.mjs` 运行。演示账号的密码都是 `demo`，只在本机使用。

为了让[快速开始](getting-started.md)不接登录也能看到数据，这套接口的读取允许匿名访问（只能读取华东工作区）；会话接口与全部写接口必须登录，未登录返回 `401`。真实后端通常对所有接口都要求登录。

| 方法与路径 | 用途 | 返回 |
| --- | --- | --- |
| `POST /api/login` | 登录 | `{ token, session }` |
| `GET /api/session`、`POST /api/session/workspace` | 当前会话、切换工作区 | 会话：`{ user, abilities, workspaces, workspace }` |
| `GET /api/suppliers` | 列表，参数 `page`、`pageSize`、`keyword`、`status`、`region`、`city`、`level`、`minAmount`、`maxAmount`、`createdFrom`、`createdTo`、`sort` | `{ data: { items, total } }` |
| `GET /api/suppliers/:id` | 详情 | 记录本身，含 `version` |
| `POST /api/suppliers` | 新建 | `201`，`{ data: { id } }` |
| `PATCH /api/suppliers/:id` | 更新，请求体带 `version` | 记录本身；版本不一致时 `409` |
| `DELETE /api/suppliers/:id` | 删除 | `204`，无正文 |
| `POST /api/suppliers/:id/status` | 启用或停用，请求体 `{ status, version }` | 记录本身 |
| `GET /api/suppliers/:id/notes`、`POST /api/suppliers/:id/notes` | 备注列表、添加备注 | `{ data: [...] }`；`201`，`{ data: 备注 }` |
| `GET /api/cities?region=` | 城市候选 | `{ data: [{ value, label }] }` |

错误响应统一为 `{ message, requestId }`，字段错误再加 `fields: [{ path, message }]`。

```js file=mock-api.mjs
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'

/**
 * 本地联调用的最小接口服务：只依赖 Node 内置模块，模拟一套已有的后端。
 *   node mock-api.mjs             监听 7001
 *   PORT=7002 node mock-api.mjs   指定端口
 * 读取接口允许匿名访问（只能看华东），方便先跑通页面；会话接口与全部写接口必须登录。
 */
const PORT = Number(process.env.PORT ?? 7001)
const WORKSPACES = { east: '华东', north: '华北' }
const CITIES = { east: ['上海', '杭州', '南京'], south: ['广州', '深圳'], north: ['北京', '天津'] }
const ACCOUNTS = {
  admin: { password: 'demo', name: '采购管理员', abilities: ['*'], workspaces: ['east', 'north'] },
  buyer: { password: 'demo', name: '采购员', abilities: ['supplier.view', 'supplier.create', 'supplier.edit', 'supplier.note'], workspaces: ['east'] },
  viewer: { password: 'demo', name: '访客', abilities: ['supplier.view'], workspaces: ['east'] },
}
const LABELS = {
  name: '供应商名称',
  contact: '联系人',
  phone: '联系电话',
  region: '地区',
  city: '城市',
  level: '供应商等级',
  annualAmount: '年合作金额',
  settlement: '结算方式',
}
const WRITABLE = Object.keys(LABELS)
const SORTABLE = ['name', 'level', 'annualAmount', 'createdAt']

function seed(prefix, count) {
  const regions = Object.keys(CITIES)
  return Array.from({ length: count }, (_, i) => {
    const region = regions[i % regions.length]
    return {
      id: `S-${String(i + 1).padStart(3, '0')}`,
      version: 1,
      name: i === 0 ? `${prefix}云杉商贸` : `${prefix}合作供应商 ${i + 1}`,
      contact: `联系人${i + 1}`,
      phone: `1390000${String(i).padStart(4, '0')}`,
      region,
      city: CITIES[region][i % CITIES[region].length],
      level: (i % 5) + 1,
      annualAmount: 100000 + i * 25000,
      status: i % 6 === 5 ? 'inactive' : 'active',
      noteCount: 0,
      createdAt: `2025-${String((i % 12) + 1).padStart(2, '0')}-10T08:00:00.000+08:00`,
    }
  })
}

const db = { east: seed('华东', 43), north: seed('华北', 12) }
const notes = { east: [], north: [] }
const tokens = new Map()
let seq = { east: 43, north: 12 }
let noteSeq = 0

const can = (user, ability) => user.abilities.includes('*') || user.abilities.includes(ability)
const sessionOf = (user, workspace) => ({
  user: { id: user.username, name: user.name },
  abilities: user.abilities,
  workspaces: user.workspaces.map((id) => ({ id, label: WORKSPACES[id] })),
  workspace,
})

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** 校验一条记录；partial 表示只检查给出的字段（更新），optional 的字段可以不填。返回字段错误列表。 */
function validate(record, partial) {
  const errors = []
  const check = (key, ok, message, optional = false) => {
    if (partial && !(key in record)) return
    const value = record[key]
    if (value === undefined || value === '') {
      if (!optional) errors.push({ path: key, message: `${LABELS[key]}必填` })
    } else if (!ok(value)) {
      errors.push({ path: key, message })
    }
  }
  check('name', (v) => typeof v === 'string' && v.length <= 60, '名称最多 60 个字')
  // 联系方式可以不填：项目覆盖里可以移除这两个字段。
  check('contact', (v) => typeof v === 'string' && v.length <= 20, '联系人最多 20 个字', true)
  check('phone', (v) => typeof v === 'string' && /^1\d{10}$/.test(v), '请填写 11 位手机号', true)
  check('region', (v) => v in CITIES, '地区不正确')
  check('city', (v) => typeof v === 'string', '城市不正确')
  check('level', (v) => Number.isInteger(v) && v >= 1 && v <= 5, '等级是 1 到 5 的整数')
  check('annualAmount', (v) => Number.isSafeInteger(v) && v >= 0, '金额是最小单位的非负整数', true)
  check('settlement', (v) => ['monthly', 'prepay'].includes(v), '结算方式不正确', true)
  if (errors.length === 0 && !CITIES[record.region].includes(record.city)) errors.push({ path: 'city', message: '城市不属于所选地区' })
  return errors
}

const server = createServer(async (req, res) => {
  const requestId = req.headers['x-request-id'] ?? randomUUID()
  res.setHeader('x-request-id', requestId)
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  const fail = (status, message, fields) => send(status, fields ? { message, fields, requestId } : { message, requestId })
  const url = new URL(req.url, 'http://localhost')
  const { pathname } = url
  const param = (name) => url.searchParams.get(name)

  try {
    // 1. 登录：不需要凭证
    if (req.method === 'POST' && pathname === '/api/login') {
      const { username, password } = await readBody(req)
      if (!ACCOUNTS[username] || ACCOUNTS[username].password !== password) return fail(401, '账号或密码不正确')
      const token = randomUUID()
      tokens.set(token, username)
      return send(200, { token, session: sessionOf(ACCOUNTS[username], ACCOUNTS[username].workspaces[0]) })
    }

    // 2. 已登录的用户；没有令牌时是匿名访客，只能读取华东
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? ''
    const username = tokens.get(token)
    const anonymous = username === undefined
    const user = anonymous ? { username: 'anonymous', name: '匿名访客', abilities: ['supplier.view'], workspaces: ['east'] } : { username, ...ACCOUNTS[username] }

    // 3. 会话与工作区（必须登录）
    if (pathname.startsWith('/api/session')) {
      if (anonymous) return fail(401, '请先登录')
      if (req.method === 'GET' && pathname === '/api/session') {
        const asked = req.headers['x-vsa-workspace']
        return send(200, sessionOf(user, user.workspaces.includes(asked) ? asked : user.workspaces[0]))
      }
      if (req.method === 'POST' && pathname === '/api/session/workspace') {
        const { workspace } = await readBody(req)
        if (!user.workspaces.includes(workspace)) return fail(403, '你不在这个工作区里')
        return send(200, sessionOf(user, workspace))
      }
    }

    // 4. 业务接口：工作区由请求头指定；匿名访客固定为华东
    const workspace = anonymous ? 'east' : req.headers['x-vsa-workspace']
    if (!user.workspaces.includes(workspace)) return fail(403, '你不在这个工作区里')
    const rows = db[workspace]

    if (req.method === 'GET' && pathname === '/api/cities') {
      return send(200, { data: (CITIES[param('region')] ?? []).map((city) => ({ value: city, label: city })) })
    }

    if (req.method === 'GET' && pathname === '/api/suppliers') {
      let found = rows.filter(
        (row) =>
          row.name.includes(param('keyword') ?? '') &&
          // 项目覆盖里可以移除联系方式，记录里可能没有这两个字段
          (row.contact ?? '').includes(param('contact') ?? '') &&
          (!param('status') || param('status').split(',').includes(row.status)) &&
          ['region', 'city'].every((key) => !param(key) || row[key] === param(key)) &&
          (!param('level') || String(row.level) === param('level')) &&
          (!param('minAmount') || row.annualAmount >= Number(param('minAmount'))) &&
          (!param('maxAmount') || row.annualAmount <= Number(param('maxAmount'))) &&
          (!param('createdFrom') || Date.parse(row.createdAt) >= Date.parse(param('createdFrom'))) &&
          (!param('createdTo') || Date.parse(row.createdAt) < Date.parse(param('createdTo'))),
      )
      found = [...found].sort((a, b) => a.id.localeCompare(b.id))
      // 稳定排序：先按规则倒序逐个排，最后仍按主键有序
      for (const rule of (param('sort') ?? '').split(',').filter(Boolean).reverse()) {
        const [field, dir] = rule.split('.')
        if (!SORTABLE.includes(field)) continue
        found = [...found].sort((a, b) => (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0) * (dir === 'desc' ? -1 : 1))
      }
      const page = Number(param('page') ?? 1)
      const pageSize = Number(param('pageSize') ?? 20)
      return send(200, { data: { items: found.slice((page - 1) * pageSize, page * pageSize), total: found.length } })
    }

    // 5. 写接口：必须登录
    if (anonymous) return fail(401, '请先登录')

    if (req.method === 'POST' && pathname === '/api/suppliers') {
      if (!can(user, 'supplier.create')) return fail(403, '没有新建供应商的权限')
      const body = await readBody(req)
      const unknown = Object.keys(body).filter((key) => !WRITABLE.includes(key))
      if (unknown.length > 0) return fail(400, '提交了未知的字段', unknown.map((key) => ({ path: key, message: '未知的字段' })))
      const errors = validate(body, false)
      if (errors.length > 0) return fail(400, '提交的内容有误', errors)
      const id = `S-${String(++seq[workspace]).padStart(3, '0')}`
      rows.push({ id, version: 1, status: 'active', noteCount: 0, annualAmount: 0, createdAt: new Date().toISOString(), ...body })
      return send(201, { data: { id } })
    }

    const match = /^\/api\/suppliers\/([^/]+)(\/(status|notes))?$/.exec(pathname)
    const row = match && rows.find((item) => item.id === match[1])
    if (!row) return fail(404, '记录不存在或已被删除')
    const action = match[3]

    if (req.method === 'GET' && !action) return send(200, row)
    if (req.method === 'GET' && action === 'notes') return send(200, { data: notes[workspace].filter((note) => note.supplierId === row.id) })

    if (req.method === 'DELETE' && !action) {
      if (!can(user, 'supplier.remove')) return fail(403, '没有删除供应商的权限')
      rows.splice(rows.indexOf(row), 1)
      res.writeHead(204)
      return res.end()
    }

    if (req.method === 'PATCH' && !action) {
      if (!can(user, 'supplier.edit')) return fail(403, '没有修改供应商的权限')
      const body = await readBody(req)
      const unknown = Object.keys(body).filter((key) => key !== 'version' && !WRITABLE.includes(key))
      if (unknown.length > 0) return fail(400, '提交了未知的字段', unknown.map((key) => ({ path: key, message: '未知的字段' })))
      if (body.version !== row.version) return fail(409, '这条记录已被他人修改，请核对后再保存')
      const errors = validate({ ...row, ...body }, true)
      if (errors.length > 0) return fail(400, '提交的内容有误', errors)
      Object.assign(row, Object.fromEntries(WRITABLE.filter((key) => key in body).map((key) => [key, body[key]])), { version: row.version + 1 })
      return send(200, row)
    }

    if (req.method === 'POST' && action === 'status') {
      if (!can(user, 'supplier.edit')) return fail(403, '没有修改供应商的权限')
      const { status, version } = await readBody(req)
      if (!['active', 'inactive'].includes(status)) return fail(400, '状态不正确', [{ path: 'status', message: '状态不正确' }])
      if (version !== row.version) return fail(409, '这条记录已被他人修改，请刷新后再试')
      Object.assign(row, { status, version: row.version + 1 })
      return send(200, row)
    }

    if (req.method === 'POST' && action === 'notes') {
      if (!can(user, 'supplier.note')) return fail(403, '没有添加备注的权限')
      const { content } = await readBody(req)
      if (typeof content !== 'string' || content.trim() === '') return fail(400, '请填写备注内容', [{ path: 'content', message: '请填写备注内容' }])
      const note = { id: `N-${++noteSeq}`, supplierId: row.id, content: content.trim(), by: user.name, at: new Date().toISOString() }
      notes[workspace].push(note)
      row.noteCount += 1
      return send(201, { data: note })
    }

    return fail(404, '没有这个接口')
  } catch {
    return fail(400, '请求格式不正确')
  }
})

server.listen(PORT, '127.0.0.1', () => console.log(`mock api: http://127.0.0.1:${PORT}/api/`))
```

## 演示账号

| 账号 | 密码 | 能力 | 工作区 |
| --- | --- | --- | --- |
| `admin` | `demo` | 全部（`*`） | 华东、华北 |
| `buyer` | `demo` | 查看、新建、编辑、添加备注；不能删除，不能改年合作金额 | 华东 |
| `viewer` | `demo` | 只读 | 华东 |

三个账号用来验证[身份与权限](auth.md)里的裁剪：`buyer` 打开编辑抽屉时，“年合作金额”只读并写明所需的能力；`viewer` 看不到任何写入入口，直接调用写接口也会被后端以 `403` 拒绝。
