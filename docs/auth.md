# 身份、权限与工作区

[返回 README](../README.md) · [快速开始](getting-started.md) · [模型](model.md) · [嵌入已有 Vue 系统](embed.md)

框架不提供登录界面，也不认识任何角色名。宿主告诉框架“当前是谁、有哪些能力、在哪个工作区”，框架据此裁剪菜单、字段与动作。数据范围与每一次写入的合法性仍然由服务端判定。

## 三个概念

| 概念 | 举例 | 边界 |
| --- | --- | --- |
| 宿主应用 | 零售后台、CRM、运维平台 | 独立的仓库、依赖、登录与部署 |
| 工作区 | 零售后台里的华东区、华南区 | 同一应用内可切换的上下文，决定菜单、数据范围与可见动作 |
| 能力 | `supplier.view`、`supplier.edit` | 宿主把角色、部门映射成的能力键，框架只认它们 |

## 会话来源

会话来源是一个对象，作为 `createAdminApp` 的 `session` 选项传入。框架在它读取完成之前不请求任何业务数据。

| 方法 | 必要性 | 说明 |
| --- | --- | --- |
| `load({ signal })` | 必须 | 读取当前会话，返回 `SessionInfo`；未登录返回 `null`。读取失败时抛错，页面显示可重试的状态 |
| `headers()` | 可选 | 发送请求前附加的凭证头。凭证只在发送时附加，不进入配置、查询键与地址栏 |
| `refresh()` | 可选 | 续期凭证，返回 `true` 表示成功。并发的 `401` 只调用一次 |
| `switchWorkspace(id, { signal })` | 可选 | 宿主确认新工作区的资格，返回该工作区下的会话（能力可能不同） |
| `login()` | 可选 | 未登录或登录过期时，“去登录”按钮调用它，通常跳转到宿主的登录页 |

`SessionInfo` 的形状：

| 键 | 说明 |
| --- | --- |
| `user` | `{ id, name }` |
| `abilities` | 当前工作区下的能力键数组；包含 `'*'` 表示拥有全部能力 |
| `workspace` | 当前工作区的 `id` |
| `workspaces` | 可切换的工作区 `{ id, label }` 数组；不提供时不显示切换入口 |

键名写错或缺少 `load` 时，启动即报错并指明键名。

下面是[接入已有后端](backend.md)那套接口对应的会话来源。登录页把令牌和当前工作区放在 `sessionStorage`，这里读取并随请求带上：

```ts file=app/session.ts
import type { SessionInfo, SessionSource } from '@lh199.123/vue-schema-admin/pages'
import config from '../config/config.default'
import { workspaceHeaders } from './lib/http.ts'

const TOKEN_KEY = 'supplier-admin.token'
const WORKSPACE_KEY = 'supplier-admin.workspace'

/** 在边界上校验接口返回的会话：逐项确认类型，再交给框架。 */
function toSessionInfo(value: unknown): SessionInfo {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('会话格式不正确')
  const { user, abilities, workspaces, workspace } = value as Record<string, unknown>
  if (typeof user !== 'object' || user === null || typeof workspace !== 'string') throw new Error('会话里缺少用户或工作区')
  const { id, name } = user as Record<string, unknown>
  if (typeof id !== 'string' || typeof name !== 'string') throw new Error('会话里缺少用户信息')
  if (!Array.isArray(abilities) || !abilities.every((a) => typeof a === 'string')) throw new Error('会话里的能力列表不正确')
  if (!Array.isArray(workspaces) || !workspaces.every((w) => typeof w === 'object' && w !== null && typeof (w as { id?: unknown }).id === 'string' && typeof (w as { label?: unknown }).label === 'string')) {
    throw new Error('会话里的工作区列表不正确')
  }
  return {
    user: { id, name },
    abilities: abilities as string[],
    workspaces: workspaces as { id: string; label: string }[],
    workspace,
  }
}

export const session: SessionSource = {
  /** 令牌无效时清掉它并返回 null（未登录）；接口服务不可达时抛错，由框架显示可重试的状态。 */
  async load({ signal }) {
    const token = sessionStorage.getItem(TOKEN_KEY)
    const workspace = sessionStorage.getItem(WORKSPACE_KEY)
    if (token === null || workspace === null) return null
    const response = await fetch(`${config.apiBase}session`, { signal, headers: { authorization: `Bearer ${token}`, ...workspaceHeaders(workspace) } })
    if (response.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY)
      return null
    }
    if (!response.ok) throw new Error(`读取登录状态失败（HTTP ${String(response.status)}）`)
    return toSessionInfo(await response.json())
  },

  /** 框架的请求客户端在每次发送前调用它。 */
  headers: () => {
    const token = sessionStorage.getItem(TOKEN_KEY)
    const workspace = sessionStorage.getItem(WORKSPACE_KEY)
    return { ...(token ? { authorization: `Bearer ${token}` } : {}), ...workspaceHeaders(workspace) }
  },

  /** 切换工作区由服务端确认资格；被拒绝时抛错，框架保留原工作区并给出失败状态。 */
  async switchWorkspace(id, { signal }) {
    const token = sessionStorage.getItem(TOKEN_KEY)
    const current = sessionStorage.getItem(WORKSPACE_KEY) ?? id
    const response = await fetch(`${config.apiBase}session/workspace`, {
      method: 'POST',
      signal,
      headers: { authorization: `Bearer ${token ?? ''}`, 'content-type': 'application/json', ...workspaceHeaders(current) },
      body: JSON.stringify({ workspace: id }),
    })
    if (!response.ok) throw new Error(response.status === 403 ? '没有这个工作区的权限' : `切换工作区失败（HTTP ${String(response.status)}）`)
    const info = toSessionInfo(await response.json())
    sessionStorage.setItem(WORKSPACE_KEY, info.workspace ?? id)
    return info
  },

  /** 未登录或登录过期时，“去登录”跳到登录页，登录后回到当前地址。 */
  login() {
    location.assign(`${config.base}login.html?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`)
  },
}
```

把它接到入口上：

```ts file=app/main.ts
import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import config from '../config/config.default'
import { session } from './session'

createAdminApp({
  config,
  models: import.meta.glob('/model/**/*.ts', { eager: true }),
  providers: import.meta.glob('/app/api/*.ts', { eager: true }),
  session,
}).mount('#app')
```

## 登录页

登录界面属于宿主。下面是最小的一页，放在 `public/login.html`，部署后位于 `<base>login.html`。它是静态文件，不经过打包，接口前缀与登录后的首页要和配置保持一致。

```html file=public/login.html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" href="data:," />
    <title>登录 · 供应商后台</title>
    <style>
      body {
        display: grid;
        place-items: center;
        min-height: 100vh;
        margin: 0;
        background: #f6f4ef;
        color: #22201c;
        font: 15px/1.5 system-ui, sans-serif;
      }
      form {
        display: grid;
        gap: 14px;
        width: min(360px, 90vw);
        padding: 32px;
        border-radius: 18px;
        background: #fff;
      }
      h1 {
        margin: 0;
        font-size: 22px;
      }
      label {
        display: grid;
        gap: 6px;
        font-size: 13px;
        font-weight: 600;
      }
      input {
        box-sizing: border-box;
        width: 100%;
        height: 42px;
        padding: 0 14px;
        border: 1px solid #dcd6cc;
        border-radius: 10px;
        font: inherit;
      }
      button {
        height: 40px;
        border: 0;
        border-radius: 20px;
        background: #c2410c;
        color: #fff;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      p {
        min-height: 20px;
        margin: 0;
        color: #b42318;
        font-size: 13px;
      }
    </style>
  </head>
  <body>
    <!-- 宿主自己的登录页：框架不提供登录界面，未登录时由 session.login() 跳到这里 -->
    <form id="login" novalidate>
      <h1>登录供应商后台</h1>
      <label>账号<input name="username" autocomplete="username" required /></label>
      <label>密码<input name="password" type="password" autocomplete="current-password" required /></label>
      <button type="submit">登录</button>
      <p id="message" role="alert"></p>
    </form>
    <script type="module">
      const form = document.querySelector('#login')
      const message = document.querySelector('#message')
      // 接口前缀与登录后的首页：与 config/config.default.ts、app/session.ts 保持一致
      const API = '/api/'
      const HOME = '/admin/'
      form.addEventListener('submit', async (event) => {
        event.preventDefault()
        message.textContent = ''
        try {
          const response = await fetch(`${API}login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ username: form.username.value.trim(), password: form.password.value }),
          })
          if (!response.ok) {
            message.textContent = response.status === 401 ? '账号或密码不正确' : `登录失败（HTTP ${response.status}）`
            return
          }
          const body = await response.json()
          sessionStorage.setItem('supplier-admin.token', body.token)
          sessionStorage.setItem('supplier-admin.workspace', body.session.workspace)
          const next = new URLSearchParams(location.search).get('next')
          location.replace(next && next.startsWith(HOME) ? next : HOME)
        } catch {
          message.textContent = '连不上接口服务'
        }
      })
    </script>
  </body>
</html>
```

## 权限控制在哪里

模型里用三个位置声明所需的能力，框架按当前会话裁剪：

| 位置 | 模型里的键 | 没有能力时 |
| --- | --- | --- |
| 菜单与页面 | `menu.ability` | 菜单不显示；直接打开地址显示“没有权限查看”和所需的能力，不请求数据 |
| 字段 | `ability.read`、`ability.write` | 不可读：从筛选、列表、表单和详情中移除。可读不可写：编辑时只读并写明所需的能力，新增时不出现 |
| 动作 | `action.ability` | 不显示该动作 |

会话里的 `abilities` 含有 `'*'` 时视为拥有全部能力。切换工作区或换账号后，框架用新的能力重新裁剪；提交时按当前能力重算可写字段，旧草稿里已经失去权限的字段不会被提交。

```ts
menu: { path: '/suppliers', icon: 'truck', ability: 'supplier.view' }
{ id: 'annualAmount', kind: 'money', /* … */ ability: { write: 'supplier.amount.write' } }
{ id: 'remove', label: '删除', scope: 'row', ability: 'supplier.remove', danger: true }
```

[本地接口](backend.md)的三个账号可以看到裁剪的效果：

| 账号 | 能力 | 页面表现 |
| --- | --- | --- |
| `admin` | `*` | 全部菜单、字段与动作 |
| `buyer` | 查看、新建、编辑、添加备注 | 没有“删除”；编辑时“年合作金额”只读并提示需要 `supplier.amount.write`；新建时不出现该字段 |
| `viewer` | 只有 `supplier.view` | 没有新建、编辑与任何行内动作；直接调用写接口被后端以 `403` 拒绝 |

前端的裁剪只决定用户看得到什么、能发起哪些操作。**服务端必须独立校验每次读写**，并在分页、统计和导出前限定数据范围；没有查看权限的字段不能通过排序、筛选或错误详情泄露。

## 工作区

会话里提供多个 `workspaces` 时，页面顶部出现工作区切换入口。切换按固定的顺序进行：

1. 有未保存的更改时先确认；用户取消则保留原工作区的全部状态。
2. 确认切换后暂停新操作。已提交的写入记录原工作区，不会在新工作区重放。
3. 递增会话代次，取消旧查询，清空行选择、远程候选、草稿和只属于旧工作区的路由状态。
4. 宿主的 `switchWorkspace` 确认资格，返回新工作区下的能力。
5. 重新生成菜单与页面。当前页面在新工作区不可见时回到第一个可见菜单并说明原因。
6. 切换失败时给出明确状态，可以重试或留在原工作区。

每个查询的键都带有实例、工作区与会话代次，所以旧工作区的迟到响应不会写进新界面。数据属于哪个工作区由服务端判定，前端只负责把工作区随请求带上（示例里是请求头 `x-vsa-workspace`）。

## 登录过期

请求得到 `401` 时，框架先调用一次 `refresh()`；并发出现的多个 `401` 只续期一次。

| 场景 | 行为 |
| --- | --- |
| 续期成功，原请求是读取 | 用新凭证重试一次 |
| 续期成功，原请求是写入 | 不重放，提示“登录已续期，请重新提交”，草稿保留 |
| 续期失败或没有提供 `refresh` | 清空页面并显示“登录已过期”，“重新登录”调用 `login()`；重新登录后回到当前页面 |

没有提供 `session` 时不做前端裁剪，所有菜单、字段与动作都可见，数据范围完全由服务端决定。

## 接入企业单点登录

单点登录、OAuth 或网关鉴权的系统通常没有“续期”的概念：登录状态由网关维护，过期时整页跳转。这时 `load` 直接读取网关的会话接口，`login` 跳到统一登录页即可，不需要 `refresh`。已经登录的宿主页面里嵌入管理页时，会话来源可以只包装宿主内存里的当前账号，见[嵌入已有 Vue 系统](embed.md)。
