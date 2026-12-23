# 嵌入已有 Vue 系统

[返回 README](../README.md) · [身份与权限](auth.md) · [数据提供器](data-provider.md) · [自定义与主题](customization.md)

已有系统只需要增加一页管理功能时，不必改用框架的外壳，也不用换构建配置。在自己的 Vue 3 项目里安装框架，在对应的路由组件中创建一个嵌入实例：它只渲染内容区（页头、页签、表格、抽屉），沿用宿主的路由、登录、请求客户端与主题；卸载后宿主恢复原样。

下面以一个已有的 CRM 为例：它有自己的导航、模拟单点登录、请求封装和 Element Plus 版本，要在“客户管理”路由下加一页客户列表，并把“转移负责人”做成宿主的审批流程。

## 嵌入时不变的几件事

| 宿主已有的 | 嵌入后 |
| --- | --- |
| Vite 配置、`index.html`、启动与构建命令 | 不变。嵌入不使用 `vsa` 命令，框架样式由宿主入口引入 |
| Vue、Vue Router、Element Plus 的版本 | 不变。框架把它们声明为可选依赖，沿用宿主安装的版本 |
| 路由 | 不变。嵌入实例把自己的页面状态写进地址栏参数 `vsa.<键>`，不占用路径 |
| 登录与请求客户端 | 沿用。会话来源包装宿主的当前账号，请求通过宿主的客户端发出 |
| 主题与全局样式 | 不变。框架样式只作用于实例根节点 `.vsa-app` |

同页只能有一个实例占用地址路径。嵌入时必须传 `urlKey`，同页放多个实例时每个实例的 `urlKey` 要不同。

## 1. 安装

在宿主项目里安装框架（本地 tgz 或发布后的注册表版本），不需要 Fastify：

```sh
npm install ./vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz
```

## 2. 示例宿主

下面的文件构成一个最小但完整的宿主，用来演示嵌入的写法。真实项目里对应的是宿主已有的 `main.ts`、`App.vue`、请求封装与 Vite 配置。

```json file=package.json
{
  "name": "crm-host",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "vue-tsc --noEmit"
  },
  "dependencies": {
    "@lh199.123/vue-schema-admin": "file:./vendor/lh199.123-vue-schema-admin-0.1.0-alpha.3.tgz",
    "element-plus": "2.11.7",
    "vue": "3.5.47",
    "vue-router": "4.5.1"
  },
  "devDependencies": {
    "@types/node": "24.19.5",
    "@vitejs/plugin-vue": "6.1.1",
    "typescript": "5.9.3",
    "vite": "8.4.3",
    "vue-tsc": "3.4.1"
  }
}
```

```json file=tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client", "node"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": false,
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "src/**/*.vue", "mock-crm-api.ts", "vite.config.ts"]
}
```

```html file=index.html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>客户通 CRM</title>
  </head>
  <body>
    <div id="crm"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

```ts file=vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { crmApi } from './mock-crm-api.ts'

// 宿主已有的 Vite 配置。这里只多了一个本地联调用的模拟接口，嵌入框架不需要改任何配置。
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'mock-crm-api',
      configureServer(server) {
        server.middlewares.use('/crm-api', crmApi())
      },
      configurePreviewServer(server) {
        server.middlewares.use('/crm-api', crmApi())
      },
    },
  ],
})
```

```ts file=mock-crm-api.ts
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * 本地模拟的 CRM 接口：模拟单点登录、两个组织（客户编号故意复用）、服务端脱敏。
 * 只用于本机演示，数据保存在进程内存里。
 */
const OWNERS = ['a1', 'a2', 'b1']

function team(prefix: string) {
  return Array.from({ length: 43 }, (_, i) => ({
    customerNo: ['00123', '123'][i] ?? String(200 + i),
    name: `${prefix}合作客户 ${i + 1}`,
    phone: `1380000${String(10000 + i).slice(-4)}`,
    owner: 'a1',
    pending: '',
    version: 1,
  }))
}

type Customer = ReturnType<typeof team>[number]

export function crmApi() {
  const data = { sales: team('华东 · '), guest: team('华南 · ') }
  const sessions = new Map<string, { role: keyof typeof data; expires: number }>()
  /** 服务端脱敏：列表、详情与导出都不返回完整号码。 */
  const masked = (row: Customer) => ({ ...row, phone: `${row.phone.slice(0, 3)}****${row.phone.slice(-4)}` })

  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    const url = new URL(req.url ?? '/', 'http://localhost')
    const send = (status: number, payload: unknown) => {
      res.writeHead(status)
      res.end(JSON.stringify(payload))
    }
    const fail = (status: number, message: string) => send(status, { message })
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? ''

    // 模拟单点登录：选择一个身份
    if (req.method === 'POST' && url.pathname === '/session') {
      const role = url.searchParams.get('role')
      if (role !== 'sales' && role !== 'guest') return fail(400, '无效身份')
      const key = randomUUID()
      sessions.set(key, { role, expires: Date.now() + 1_800_000 })
      return send(200, { key, role, name: role === 'sales' ? '华东销售' : '华南外包' })
    }

    const session = sessions.get(token)
    if (!session || session.expires <= Date.now()) {
      sessions.delete(token)
      return fail(401, '请重新登录')
    }
    const rows = data[session.role]

    if (req.method === 'GET' && url.pathname === '/customers') {
      const offset = Number(url.searchParams.get('offset'))
      const limit = Number(url.searchParams.get('limit'))
      if (!Number.isSafeInteger(offset) || offset < 0 || ![20, 50, 100].includes(limit)) return fail(400, '分页参数无效')
      const matches = rows.filter((row) => row.name.includes(url.searchParams.get('name') ?? ''))
      return send(200, { payload: { items: matches.slice(offset, offset + limit).map(masked), count: matches.length } })
    }

    const row = rows.find((item) => url.pathname === `/customers/${item.customerNo}`)
    if (!row) return fail(404, '客户不存在')
    if (req.method === 'GET') return send(200, masked(row))
    if (session.role !== 'sales' || req.method !== 'PATCH') return fail(403, '只读账号')

    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { owner?: unknown; version?: unknown }
    if (typeof body.owner !== 'string' || !OWNERS.includes(body.owner)) return fail(422, '负责人无效')
    if (body.version !== String(row.version) || row.pending !== '') return fail(409, '版本过期或正在审批')
    // 发起转移只写待审批人，审批通过前不改变归属
    row.pending = body.owner
    row.version += 1
    return send(200, masked(row))
  }
}
```

```ts file=src/main.ts
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'

// 宿主已有的入口与路由，嵌入框架不需要改动
createApp(App)
  .use(
    createRouter({
      history: createWebHashHistory(),
      routes: [
        { path: '/', component: { render: () => null } },
        { path: '/customers', component: { render: () => null } },
        { path: '/approval/:id', component: { render: () => null } },
      ],
    }),
  )
  .mount('#crm')
```

```ts file=src/api/http.ts
import { shallowRef } from 'vue'

/** 宿主已有的请求封装与当前账号。错误带状态码，框架据此分类。 */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export interface Account {
  readonly key: string
  readonly name: string
  readonly role: 'sales' | 'guest'
}

export const account = shallowRef<Account | null>(null)

export async function login(role: Account['role']): Promise<void> {
  const response = await fetch(`/crm-api/session?role=${role}`, { method: 'POST' })
  if (!response.ok) throw new ApiError(response.status, '登录失败')
  account.value = (await response.json()) as Account
}

export function logout(): void {
  account.value = null
  // 嵌入实例把页码与筛选写在地址栏参数里；换账号时清掉它，新账号从第一页开始。
  const url = new URL(location.href)
  url.searchParams.delete('vsa.customers')
  history.replaceState(history.state, '', url)
}

/** 带当前账号凭证发请求；账号已更换时丢弃迟到的响应。 */
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = account.value
  const response = await fetch(`/crm-api/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${user?.key ?? ''}`, 'content-type': 'application/json', ...init.headers },
  })
  const text = await response.text()
  if (account.value !== user) throw new DOMException('账号已更换', 'AbortError')
  if (!response.ok) throw new ApiError(response.status, messageOf(text))
  return (text === '' ? undefined : JSON.parse(text)) as T
}

function messageOf(text: string): string {
  try {
    const body = JSON.parse(text) as { message?: unknown }
    return typeof body.message === 'string' ? body.message : `请求失败`
  } catch {
    return '请求失败'
  }
}
```

```ts file=src/org.ts
/** 宿主已有的组织架构。 */
export const teams = [
  { name: '华东销售一组', people: [{ id: 'a1', name: '林青' }, { id: 'a2', name: '王宁' }] },
  { name: '华南销售二组', people: [{ id: 'b1', name: '沈遥' }] },
]

export const people = teams.flatMap((team) => team.people)
export const memberName = (id: string): string => people.find((person) => person.id === id)?.name ?? id
```

## 3. 模型与自定义控件

模型的写法与独立后台相同，由宿主直接导入：

```ts file=src/model/customer.ts
import { defineResource } from '@lh199.123/vue-schema-admin'
import { people } from '../org.ts'

export const customer = defineResource({
  id: 'customer',
  label: '客户',
  identity: 'customerNo',
  provider: 'customer',
  menu: { path: '/customers', ability: 'customer.view' },
  actions: [{ id: 'edit', label: '申请转移', scope: 'row', ability: 'customer.transfer' }],
  fields: [
    { id: 'customerNo', kind: 'id', label: '客户编号', list: { width: 124 } },
    { id: 'name', kind: 'text', label: '客户名称', list: { width: 260 }, filter: { op: 'contains' }, form: false },
    { id: 'phone', kind: 'text', label: '联系电话', list: { width: 150 }, form: false },
    {
      id: 'owner',
      kind: 'enum',
      label: '负责人',
      list: { width: 120 },
      form: { required: true, span: 24, control: 'org-picker', help: '提交后进入审批，审批通过前原负责人不变。' },
      options: people.map((person) => ({ value: person.id, label: person.name })),
    },
    { id: 'pending', kind: 'enum', label: '待审批人', list: { width: 120 }, form: false, emptyText: '无', options: people.map((person) => ({ value: person.id, label: person.name })) },
  ],
})

export interface Customer {
  readonly customerNo: string
  readonly name: string
  readonly phone: string
  readonly owner: string
  readonly pending: string
  readonly version: number
}
```

负责人用宿主的组织架构选择，注册成自定义控件：先选小组，再选成员；切换小组时清空已选的成员并发出 `update:value`。

```vue file=src/widgets/org-picker.vue
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ControlEmits, ControlProps } from '@lh199.123/vue-schema-admin/pages'
import { teams } from '../org.ts'

const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()
const group = ref(Math.max(0, teams.findIndex((team) => team.people.some((person) => person.id === props.value))))
const members = computed(() => teams[group.value]?.people ?? [])

function choose(event: Event): void {
  emit('update:value', (event.target as HTMLSelectElement).value)
  emit('blur')
}
</script>

<template>
  <div class="org-picker">
    <select class="vsa-input" aria-label="小组" v-model="group" :disabled="disabled || readonly" @change="emit('update:value', '')">
      <option v-for="(team, index) in teams" :key="team.name" :value="index">{{ team.name }}</option>
    </select>
    <select class="vsa-input" :id="id" :aria-required="required || undefined" aria-label="负责人" :value="typeof value === 'string' ? value : ''" :disabled="disabled || readonly" :aria-invalid="invalid" :aria-describedby="describedby" @change="choose" @blur="emit('blur')">
      <option value="">选择成员</option>
      <option v-for="person in members" :key="person.id" :value="person.id">{{ person.name }}</option>
    </select>
  </div>
</template>

<style scoped>
.org-picker {
  display: grid;
  gap: 6px;
  min-width: 0;
}
</style>
```

两个原生下拉框都复用 `vsa-input`。框架控制箭头、焦点、错误和暗色背景，宿主只设置控件间距。

## 4. 嵌入一页

在宿主的“客户管理”路由组件里创建实例：挂载时 `createAdminApp(...).mount()`，卸载时 `dispose()`。账号变化时由宿主按账号重建这个组件（下一节的 `:key`），旧实例随之销毁，不会把上一个账号的数据带给下一个。

```vue file=src/pages/Customers.vue
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  createAdminApp,
  RequestError,
  type AdminApp,
  type DataProvider,
  type RequestErrorKind,
  type RequestFn,
  type RequestOptions,
  type UpdateContext,
} from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import { account, request, ApiError } from '../api/http.ts'
import { customer, type Customer } from '../model/customer.ts'
import OrgPicker from '../widgets/org-picker.vue'

/**
 * 宿主的“客户管理”路由。嵌入实例只渲染内容区，路由状态写进地址栏参数 vsa.customers。
 */
const emit = defineEmits<{ approval: [id: string] }>()
const target = ref<HTMLElement | null>(null)
let app: AdminApp | undefined
const user = account.value
if (!user) throw new Error('客户管理页需要登录后才能打开')
const editable = user.role === 'sales'

const KINDS: Record<number, RequestErrorKind> = { 401: 'unauthorized', 403: 'forbidden', 404: 'not-found', 409: 'conflict', 422: 'validation' }

/** 宿主的请求客户端 → 框架的 RequestFn：把宿主的 ApiError 转成框架的 RequestError。 */
const client: RequestFn = async <T>(options: RequestOptions): Promise<T> => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === null) continue
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, String(item))
  }
  const search = query.toString()
  // 宿主开启 exactOptionalPropertyTypes：没有的选项不写进对象，而不是写成 undefined。
  const init: RequestInit = { method: options.method ?? 'GET' }
  if (options.body !== undefined) init.body = JSON.stringify(options.body)
  if (options.signal) init.signal = options.signal
  try {
    return await request<T>(`${options.url}${search === '' ? '' : `?${search}`}`, init)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    throw new RequestError({ kind: KINDS[error.status] ?? 'server', status: error.status, message: error.message, requestId: '' })
  }
}

/** 数据提供器：把 CRM 的 offset / limit 分页与返回结构翻译成框架的契约。 */
const provider: DataProvider<Customer> = {
  async list({ page, pageSize, filters }, ctx) {
    const name = String(filters.find((filter) => filter.field === 'name')?.value ?? '')
    const query = { offset: (page - 1) * pageSize, limit: pageSize, name }
    const body = await ctx.request<{ payload: { items: Customer[]; count: number } }>({ url: 'customers', query, signal: ctx.signal })
    return { rows: body.payload.items, total: body.payload.count }
  },
  async getOne(id, ctx) {
    const record = await ctx.request<Customer>({ url: `customers/${encodeURIComponent(id)}`, signal: ctx.signal })
    return { record, version: String(record.version) }
  },
  // 只读账号不提供 update：页面没有编辑入口
  ...(editable
    ? {
        async update(id: string, patch: Readonly<Record<string, unknown>>, ctx: UpdateContext) {
          await ctx.request({ method: 'PATCH', url: `customers/${encodeURIComponent(id)}`, body: { owner: patch['owner'], version: ctx.version }, operation: ctx.operation })
          // 让框架先处理成功回执并关闭抽屉。
          setTimeout(() => { if (account.value === user && app) emit('approval', id) }, 0)
        },
      }
    : {}),
}

onMounted(() => {
  const el = target.value
  if (!el) throw new Error('找不到嵌入的挂载点')
  app = createAdminApp({
    config: { title: '客户通 CRM' },
    urlKey: 'customers',
    // 键按约定书写：资源是 model/<资源>/model.ts，提供器是 app/api/<键>.ts
    models: { '/model/customer/model.ts': { default: customer } },
    providers: { '/app/api/customer.ts': { default: provider } },
    controls: { 'org-picker': OrgPicker },
    // 会话来源包装宿主的当前账号；凭证由宿主的请求客户端附加，这里不需要 headers
    session: {
      async load() {
        return { user: { id: user.key, name: user.name }, abilities: editable ? ['customer.view', 'customer.transfer'] : ['customer.view'] }
      },
    },
    // 沿用宿主的请求客户端：登录续期与登录过期的提示由宿主负责
    request: client,
  })
  app.mount(el)
})

// 宿主真正卸载前先询问，取消后仍保留原组件与草稿。
const hostRouter = useRouter()
const confirmLeave = () => app?.session?.confirmLeave() ?? true
const stopGuard = hostRouter.beforeEach((to, from) => to.path === from.path || confirmLeave())
defineExpose({ confirmLeave })
onBeforeUnmount(() => {
  stopGuard()
  app?.dispose()
  app = undefined
})
</script>

<template>
  <div ref="target" class="customers"></div>
</template>

<style>
/* 品牌色跟随宿主：只覆盖实例根节点上的品牌变量 */
.customers .vsa-app {
  --vsa-primary: #006b60;
  --vsa-primary-hover: #074a42;
  --vsa-primary-subtle: #dbf1eb;
  --vsa-link: #006b60;
  --vsa-on-primary: #fff;
}
@media (prefers-color-scheme: dark) {
  .customers .vsa-app {
    --vsa-primary: #74dcca;
    --vsa-primary-hover: #94ebdd;
    --vsa-primary-subtle: #153d38;
    --vsa-on-primary: #092c28;
    --vsa-link: #74dcca;
  }
}
</style>
```

几点说明：

| 写法 | 原因 |
| --- | --- |
| `models` 与 `providers` 用手写的对象，键按约定书写 | `import.meta.glob` 得到的键是宿主的路径（如 `/src/model/…`），不符合 `model/<资源>/model.ts` 的位置约定；框架只按键识别，不要求文件真的在那里 |
| 必须传 `urlKey` | 嵌入实例不占用地址路径，页面状态存进 `vsa.customers` 参数；宿主路由与前进后退照常工作 |
| 模型里的 `menu.path` 不注册到宿主路由 | 嵌入模式下框架不注册菜单路由，`path` 只作为资源在实例内的地址 |
| 传 `request` | 提供器里的 `ctx.request` 就是宿主的客户端，凭证、拦截器与错误格式都沿用宿主 |

## 5. 宿主外壳

```vue file=src/App.vue
<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { account, login, logout, request, type Account } from './api/http.ts'
import { memberName } from './org.ts'
import type { Customer } from './model/customer.ts'

const Customers = defineAsyncComponent(() => import('./pages/Customers.vue'))
const route = useRoute()
const router = useRouter()
const customers = ref<{ confirmLeave(): boolean | Promise<boolean> }>()
async function switchAccount() {
  if (!customers.value || await customers.value.confirmLeave()) logout()
}
const approval = ref<Customer | null>(null)
const error = ref('')

async function signIn(role: Account['role']): Promise<void> {
  try {
    await login(role)
    await router.replace('/')
  } catch {
    error.value = '登录失败，请重试'
  }
}

/** 客户页发起转移后跳到宿主已有的审批页；返回时页码与筛选由 vsa.customers 参数恢复。 */
function approve(id: string): void {
  void router.push(`/approval/${encodeURIComponent(id)}`)
}

watch(
  () => route.params['id'],
  async (id, _, onCleanup) => {
    approval.value = null
    if (typeof id !== 'string') return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    approval.value = await request<Customer>(`customers/${encodeURIComponent(id)}`, { signal: controller.signal })
  },
  { immediate: true },
)
</script>

<template>
  <div v-if="!account" class="login">
    <h1>客户通 CRM</h1>
    <p>本地模拟单点登录 · 仅使用虚构客户</p>
    <button @click="signIn('sales')">华东销售</button>
    <button @click="signIn('guest')">华南外包（只读）</button>
    <span role="alert">{{ error }}</span>
  </div>
  <!-- 按账号重建：换号时旧页面连同嵌入实例一起卸载 -->
  <div v-else class="shell" :key="account.key">
    <header class="top">
      <strong>客户通 CRM</strong>
      <span>{{ account.name }}</span>
      <button @click="switchAccount">切换账号</button>
    </header>
    <nav class="nav">
      <RouterLink to="/">工作台</RouterLink>
      <RouterLink to="/customers">客户管理</RouterLink>
    </nav>
    <main class="content">
      <Customers ref="customers" v-if="route.path === '/customers'" @approval="approve" />
      <section v-else-if="route.path.startsWith('/approval/')" class="card">
        <h1>客户转移审批</h1>
        <p v-if="approval">{{ approval.name }} · {{ approval.customerNo }}</p>
        <p v-if="approval?.pending">{{ memberName(approval.owner) }} → {{ memberName(approval.pending) }} · 待审批</p>
        <button @click="router.back()">返回客户列表</button>
      </section>
      <section v-else class="card">
        <h1>客户跟进</h1>
        <p>进入客户管理，可以申请转移负责人。</p>
        <button @click="router.push('/customers')">进入客户管理 →</button>
      </section>
    </main>
  </div>
</template>

<style>
body {
  margin: 0;
  background: #f2f6f5;
  color: #193836;
  font: 15px system-ui, sans-serif;
}
.shell {
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  grid-template-rows: 64px 1fr;
  min-height: 100vh;
}
.top {
  display: flex;
  align-items: center;
  gap: 16px;
  grid-column: 1 / -1;
  padding: 0 24px;
  background: #103d38;
  color: #fff;
}
.top strong {
  margin-right: auto;
  font-size: 20px;
}
.nav {
  padding: 24px 14px;
  background: #fff;
}
.nav a {
  display: block;
  margin-bottom: 4px;
  padding: 12px;
  border-radius: 7px;
  color: inherit;
  text-decoration: none;
}
.nav a.router-link-active {
  background: #dbf1eb;
  font-weight: 600;
}
.content {
  min-width: 0;
  padding: 18px 24px;
}
.login,
.card {
  margin: 32px;
  padding: 32px;
  border: 1px solid #dde9e7;
  border-radius: 12px;
  background: #fff;
}
.login {
  max-width: 380px;
  margin: 18vh auto;
}
.top button,
.login button,
.card button {
  margin-right: 8px;
  padding: 10px 16px;
  border: 0;
  border-radius: 6px;
  background: #096859;
  color: #fff;
  cursor: pointer;
  font: inherit;
}
</style>
```

## 6. 运行

```sh
npm install
npm run dev
```

打开 `http://localhost:5173/`，选择身份后进入“客户管理”。页面里的筛选、翻页、详情与“申请转移”由框架渲染，导航、顶栏、登录与审批页仍是宿主自己的。

构建与平时一样，不需要为框架增加步骤：

```sh
npm run build
```

它先做类型检查，再按宿主自己的 Vite 配置产出生产包；框架样式会随嵌入页面的代码一起打包。

## 核对清单

嵌入是否正确，可以逐项核对：

| 检查 | 预期 |
| --- | --- |
| 宿主导航与顶栏样式 | 嵌入前后一致；`html` 的 `color-scheme` 保持宿主的值，页面上没有写到 `:root`、`html`、`body` 的框架规则 |
| 列表请求 | 分页参数符合宿主接口（示例为 `offset`、`limit`），凭证由宿主客户端附加 |
| 编号有前导零 | `00123` 与 `123` 打开的是两条不同的记录 |
| 抽屉与对话框 | 渲染在实例根节点内，不改 `body` 的样式与滚动；关闭后焦点回到触发按钮 |
| 离开这个路由 | 实例根节点消失，宿主的路由、弹层与前进后退照常 |
| 丢弃草稿 | 有未保存修改时，浏览器后退、切换菜单或主动换号先询问。选择继续编辑后草稿仍在 |
| 换账号 | 新账号从第一页、无条件开始。宿主在退出时清掉地址栏里的 `vsa.customers`，否则新账号会沿用上一个人的页码与筛选 |
| 丢弃草稿 | 有未保存修改时，浏览器后退、切换菜单或主动换号先询问。选择继续编辑后草稿仍在 |
| 换账号 | 新账号看不到上一个账号的任何数据，包括迟到的响应 |
| 卸载后再进入 | 能重新挂载，没有残留的监听、遮罩或样式 |

## 常见问题

| 现象 | 处理 |
| --- | --- |
| `VSA_E_MODEL_FILE` | `models` 的键不符合 `model/<资源>/model.ts` 的约定。用手写的对象并按约定书写键 |
| `VSA_E_PROVIDER_FILE` | `providers` 的键要写成 `app/api/<键>.ts` |
| `页面上的内容已清空` 或一直停在“正在确认登录状态” | `session.load` 没有返回会话。嵌入时它应直接返回宿主内存里的当前账号 |
| `urlKey "customers" 已被实例 … 使用` | 上一个实例没有 `dispose()`。在路由组件的 `onBeforeUnmount` 里释放 |
| 宿主换了自己的 Element Plus 版本后表格样式异常 | 框架只引入了表格与滚动条两份组件样式，缺配套库时会报错；确认 `element-plus` 已安装且只有一份 |
