# 自定义控件、面板、页面与主题

[返回 README](../README.md) · [模型](model.md) · [身份与权限](auth.md) · [嵌入已有 Vue 系统](embed.md)

标准管理页覆盖不到的部分，按影响范围从小到大选择扩展方式：

| 需求 | 方式 | 影响范围 |
| --- | --- | --- |
| 改列标题、顺序、宽度、对齐 | 字段上的 `list` 投影 | 一个字段 |
| 表单里换一种输入控件 | 自定义控件 `controls` + `form.control` | 一个表单项 |
| 需要填参数、先预览再确认的动作 | 动作面板 `panels` + `action.panel` | 一个动作 |
| 详情页附带相关的记录或操作 | 详情侧列 `panels` + `aside` | 一个资源的详情页 |
| 整页都要自己设计 | 自定义页面 `pages` + `page` | 一个菜单项 |
| 换品牌色、固定明暗 | 配置 `theme` 与样式变量 | 整个实例 |

列表单元格目前不能单独定制：默认列表按字段类型显示文本、标签或金额，需要进度条一类的展示时，写一个自定义页面。

## 自定义控件

模型里用 `form.control` 指定控件键，再在 `createAdminApp({ controls })` 中注册组件。控件与内置控件使用同一组属性与事件：

| 属性 | 说明 |
| --- | --- |
| `id` | 输入元素的 `id`，标签的 `for` 指向它 |
| `field` | 字段定义 |
| `value` | 当前草稿值，类型由字段决定 |
| `mode` | `form`（新增与编辑）或 `filter`（筛选栏）。用自定义键注册的控件只会收到 `form`；用内置键替换内置控件时，筛选栏也会用它，这时要处理 `filter` 与“未填写” |
| `disabled`、`readonly`、`required`、`invalid` | 状态 |
| `describedby` | 说明与错误文字的 `id`，写进 `aria-describedby` |
| `options`、`busy`、`loadError` | 远程候选及其加载状态；`null` 表示使用字段的静态选项 |
| `locale`、`timeZone`、`workspace` | 上下文，供自定义控件使用：区域、业务时区（来自配置）与当前工作区 `id`（没有时为 `null`）。内置控件只用 `timeZone` 换算日期 |

| 事件 | 说明 |
| --- | --- |
| `update:value` | 用户修改了值。控件只更新草稿，不负责保存 |
| `blur` | 离开控件时发出。内置表单在提交时统一校验，不使用它；自定义控件照常发出即可 |
| `retry` | 远程候选加载失败后，用户要求重试 |

下面用五个按钮实现“供应商等级”的星级选择，替代内置的整数输入框：

```vue file=app/widgets/star-picker.vue
<script setup lang="ts">
import { computed } from 'vue'
import type { ControlEmits, ControlProps } from '@lh199.123/vue-schema-admin/pages'

/**
 * 星级选择：用五个按钮选择 1 到 5 星。与内置控件同一组属性与事件，只发出 update:value 与 blur；
 * 控件只更新草稿，不负责保存。用自定义键注册的控件只在表单里使用，筛选栏仍用内置控件。
 */
const props = defineProps<ControlProps>()
const emit = defineEmits<ControlEmits>()
const current = computed(() => (typeof props.value === 'number' ? props.value : 0))
const stars = [1, 2, 3, 4, 5]
</script>

<template>
  <div :id="props.id" class="star-picker" role="radiogroup" :aria-label="props.field.label" :aria-describedby="props.describedby">
    <button
      v-for="star in stars"
      :key="star"
      type="button"
      class="star-picker__star"
      :class="{ 'is-on': current >= star }"
      role="radio"
      :aria-checked="current === star"
      :aria-label="`${star} 星`"
      :disabled="props.disabled || props.readonly"
      @click="emit('update:value', star); emit('blur')"
    >
      ★
    </button>
  </div>
</template>

<style scoped>
.star-picker {
  display: inline-flex;
  gap: 4px;
  min-height: 42px;
  align-items: center;
}

.star-picker__star {
  padding: 0 4px;
  border: 0;
  background: none;
  color: var(--vsa-border);
  font-size: 22px;
  line-height: 1.2;
  cursor: pointer;
}

.star-picker__star.is-on {
  color: var(--vsa-warning-bar);
}

.star-picker__star:focus-visible {
  outline: 2px solid var(--vsa-primary);
  outline-offset: 2px;
  border-radius: 6px;
}

.star-picker__star:disabled {
  cursor: default;
  opacity: 0.6;
}
</style>
```

`form.control` 只作用于新增与编辑表单。筛选栏的控件由字段类型与运算符决定，不跟随 `form.control`：区间用区间控件，枚举的多选用多选，其余与该类型的内置表单控件相同（例如上面的“供应商等级”，筛选时仍是整数输入框）。

想替换筛选栏里的控件，用内置控件的名字注册（`text`、`integer`、`money`、`select`、`multi-select`、`switch`、`datetime`、`range`），例如把所有日期字段换成宿主自己的日期选择器；这种控件会同时收到 `mode: 'filter'` 与当前的 `op`。`form.control` 写了没有注册的键时，启动报 `VSA_E_CONTROL_NOT_FOUND`，指出资源文件与字段路径。

## 动作面板

需要填写参数或先预览再确认的动作，在模型里写 `panel`，框架打开对话框并读取最新记录，业务组件负责参数、预览与提交。

```vue file=app/panels/supplier-note.vue
<script setup lang="ts">
import { ref } from 'vue'
import { PanelFooter, RequestError, usePanel } from '@lh199.123/vue-schema-admin/pages'
import { workspaceHeaders } from '../lib/http.ts'

/**
 * 「添加备注」动作面板。框架负责读取最新记录、焦点、关闭与失效查询；这里负责收集参数与提交。
 * 框架渲染本组件时会传入 resourceId 与 recordId。
 */
defineProps<{ resourceId: string; recordId: string | null }>()
const panel = usePanel()
const content = ref('')
const busy = ref(false)
const failure = ref<string | null>(null)
/** 写入没有得到确定结论：不换新的操作标识重放，只能关闭后到详情页核实。 */
const unconfirmed = ref(false)

async function submit(): Promise<void> {
  if (busy.value || content.value.trim() === '') return
  const ctx = panel.writeContext()
  busy.value = true
  panel.setBusy(true)
  failure.value = null
  try {
    await panel.request({
      method: 'POST',
      url: `suppliers/${encodeURIComponent(panel.recordId ?? '')}/notes`,
      body: { content: content.value.trim() },
      headers: workspaceHeaders(ctx.workspace),
      operation: ctx.operation,
    })
    panel.done({ message: `已为「${String(panel.record.value?.name ?? '')}」添加备注`, operation: ctx.operation })
  } catch (error) {
    if (error instanceof RequestError && error.kind === 'unknown-result') unconfirmed.value = true
    else failure.value = error instanceof RequestError ? error.message : '添加失败，请重试'
  } finally {
    busy.value = false
    panel.setBusy(false)
  }
}
</script>

<template>
  <form class="note" novalidate @submit.prevent="submit">
    <p class="note__target">给「{{ panel.record.value?.name ?? '…' }}」添加备注</p>
    <label class="vsa-field">
      <span class="vsa-field__label">备注内容</span>
      <textarea v-model="content" class="vsa-input note__input" rows="4" maxlength="200" :disabled="busy" placeholder="例如：已确认新的结算账号"></textarea>
    </label>
    <p v-if="unconfirmed" class="vsa-notice vsa-notice--warning" role="alert">结果尚未确认，不会自动重试。关闭后请在详情页的备注里核实。</p>
    <p v-else-if="failure" class="vsa-notice vsa-notice--danger" role="alert">{{ failure }}</p>
    <PanelFooter>
      <button type="button" class="vsa-btn vsa-btn--quiet" @click="panel.close()">关闭</button>
      <button v-if="!unconfirmed" type="button" class="vsa-btn vsa-btn--primary" :disabled="busy || content.trim() === ''" @click="submit">{{ busy ? '提交中…' : '添加备注' }}</button>
    </PanelFooter>
  </form>
</template>

<style scoped>
.note {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.note__target {
  margin: 0;
  color: var(--vsa-text-2);
  font-size: 13px;
}

.note__input {
  height: auto;
  padding: 10px 14px;
  resize: vertical;
}
</style>
```

`usePanel()` 提供的能力：

| 成员 | 说明 |
| --- | --- |
| `recordId`、`record`、`version` | 当前记录与版本，由框架读取，与详情页、编辑抽屉共用缓存 |
| `action` | 触发面板的动作；在详情侧列里为 `null` |
| `writeContext()` | 生成写入上下文，每次调用产生新的操作标识。写入不随面板关闭而取消 |
| `request(options)` | 实例的请求客户端，附加凭证、请求标识与超时 |
| `useQuery(() => key, fn)`、`key()`、`invalidate()` | 读取本资源相关的数据：第一个参数返回查询键，`fn` 收到带 `signal` 的上下文；`invalidate()` 让列表、详情与计数重新读取 |
| `done({ message, operation })` | 写入完成：失效本资源的查询、关闭对话框并提示操作标识 |
| `close()`、`setBusy(boolean)` | 关闭面板；提交中锁住对话框 |
| `notify(text, tone, operation)` | 页面提示 |

`PanelFooter` 把按钮传送到对话框底栏（仍然在实例根节点内）；在详情侧列里原地渲染。

注意底栏的按钮不在 `<form>` 元素内部：写在 `PanelFooter` 里的 `type="submit"` 按钮点了不会提交。底栏按钮一律用 `type="button"` 并直接调用提交函数，像上面那样。需要支持回车提交时，在表单内部另外放一个隐藏的提交按钮，零售 Demo 的调整库存面板就是这样做的。

## 详情侧列

模型里的 `aside` 指向一个面板键，详情页右侧渲染它。适合放流水、备注、回执这类与当前记录相关的内容：

```vue file=app/panels/supplier-notes.vue
<script setup lang="ts">
import { PanelFooter, usePanel } from '@lh199.123/vue-schema-admin/pages'
import { workspaceHeaders } from '../lib/http.ts'

interface Note {
  id: string
  content: string
  by: string
  at: string
}

/** 详情页侧列：这条供应商的备注。查询键带有实例、工作区与会话代次前缀，写入备注后由框架失效。 */
const panel = usePanel()
const notes = panel.useQuery(() => ['notes'], (ctx) =>
  ctx.request<{ data: Note[] }>({ url: `suppliers/${encodeURIComponent(panel.recordId ?? '')}/notes`, headers: workspaceHeaders(ctx.workspace), signal: ctx.signal }),
)
</script>

<template>
  <section class="notes" aria-label="备注">
    <h2 class="notes__title">备注 <span class="vsa-num">{{ notes.state.value.data?.data.length ?? 0 }}</span></h2>
    <p v-if="notes.state.value.status === 'loading'" role="status">正在读取…</p>
    <p v-else-if="notes.state.value.status === 'error'" class="vsa-notice vsa-notice--danger" role="alert">
      备注没有加载出来。<button type="button" class="vsa-link" @click="notes.refetch()">重试</button>
    </p>
    <p v-else-if="notes.state.value.data?.data.length === 0">还没有备注。</p>
    <ul v-else class="notes__list">
      <li v-for="note in notes.state.value.data?.data" :key="note.id" class="notes__item">
        <p class="notes__content">{{ note.content }}</p>
        <span class="notes__meta">{{ note.by }} · {{ new Date(note.at).toLocaleString() }}</span>
      </li>
    </ul>
    <PanelFooter>
      <button type="button" class="vsa-btn vsa-btn--quiet" @click="notes.refetch()">刷新</button>
    </PanelFooter>
  </section>
</template>

<style scoped>
.notes {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.notes__title {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 600;
}

.notes__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.notes__item {
  padding: 12px 14px;
  border-radius: var(--vsa-radius-input);
  background: var(--vsa-bg);
}

.notes__content {
  margin: 0;
  overflow-wrap: anywhere;
}

.notes__meta {
  color: var(--vsa-text-2);
  font-size: 12px;
}
</style>
```

## 自定义页面

整页都要自己设计时，在模型里写 `page`，菜单和权限仍由模型决定，默认列表、筛选与编辑抽屉都不加载。页面的数据仍走同一个数据提供器与查询层。

```ts file=model/supplier-overview/model.ts
import { defineResource } from '@lh199.123/vue-schema-admin'

/** 自定义页面：菜单与权限由模型声明，页面是 app/pages/supplier-overview.vue。 */
export default defineResource({
  id: 'supplier-overview',
  label: '供应商概览',
  identity: 'id',
  provider: 'supplier',
  page: 'supplier-overview',
  menu: { path: '/supplier-overview', icon: 'chart', order: -10, ability: 'supplier.view' },
  fields: [
    { id: 'id', kind: 'id', label: '编号' },
    { id: 'name', kind: 'text', label: '供应商名称' },
    { id: 'annualAmount', kind: 'money', label: '年合作金额', currency: 'CNY', scale: 2 },
    { id: 'status', kind: 'enum', label: '状态', options: [{ value: 'active', label: '合作中' }, { value: 'inactive', label: '已停用' }] },
  ],
})
```

```vue file=app/pages/supplier-overview.vue
<script setup lang="ts">
import { computed } from 'vue'
import { useAdminPage } from '@lh199.123/vue-schema-admin/pages'
import type { Supplier } from '../api/supplier.ts'

/** 自定义页面：切换工作区或换号后，查询自动按新的分区重新读取。 */
const page = useAdminPage<Supplier>()
const query = page.useQuery(() => ['overview'], (ctx) =>
  page.provider.list({ page: 1, pageSize: 100, filters: [], sort: [{ field: 'annualAmount', dir: 'desc' }], cursor: null }, ctx),
)
const rows = computed(() => query.state.value.data?.rows ?? [])
const inactive = computed(() => rows.value.filter((row) => row.status === 'inactive').length)
</script>

<template>
  <section class="overview" aria-labelledby="overview-title">
    <header class="overview__head">
      <span class="overview__context">{{ page.session.state.workspace?.label ?? page.config.title }}</span>
      <h1 id="overview-title" class="overview__title">{{ page.resource.label }}</h1>
    </header>
    <p v-if="query.state.value.status === 'loading'" role="status">正在读取…</p>
    <p v-else-if="query.state.value.status === 'error'" class="vsa-notice vsa-notice--danger" role="alert">
      没能读取供应商。<button type="button" class="vsa-link" @click="query.refetch()">重试</button>
    </p>
    <template v-else>
      <div class="overview__stats">
        <div class="overview__stat"><span>供应商</span><strong class="vsa-num">{{ rows.length }}</strong></div>
        <div class="overview__stat"><span>已停用</span><strong class="vsa-num">{{ inactive }}</strong></div>
      </div>
      <h2 class="overview__sub">年合作金额最高的 5 家</h2>
      <ol class="overview__list">
        <li v-for="row in rows.slice(0, 5)" :key="row.id"><span>{{ row.name }}</span><span class="vsa-num">{{ row.id }}</span></li>
      </ol>
    </template>
  </section>
</template>

<style scoped>
.overview {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 960px;
}

.overview__context {
  color: var(--vsa-text-2);
  font-size: 13px;
}

.overview__title {
  margin: 8px 0 0;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.25;
}

.overview__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.overview__stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 20px;
  border: 1px solid var(--vsa-border);
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
  color: var(--vsa-text-2);
  font-size: 13px;
}

.overview__stat strong {
  color: var(--vsa-text);
  font-size: 32px;
}

.overview__sub {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.overview__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--vsa-border);
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.overview__list li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 20px;
}

.overview__list li + li {
  border-top: 1px solid var(--vsa-divider);
}
</style>
```

`useAdminPage()` 提供 `resource`、`provider`、`session`、`config`、`request`、`access`（按身份裁剪后的计划）、`useQuery(() => key, fn)`、`key()`、`invalidate()` 与 `notify()`。`useQuery` 的第一个参数返回查询键，第二个参数在键变化时重新读取，组件卸载时取消在途请求。

## 完整的入口

把控件、面板与自定义页面注册到入口上：

```ts file=app/main.ts
import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import config from '../config/config.default'
import { session } from './session'
import SupplierNotePanel from './panels/supplier-note.vue'
import SupplierNotesPanel from './panels/supplier-notes.vue'
import StarPicker from './widgets/star-picker.vue'

createAdminApp({
  config,
  models: import.meta.glob('/model/**/*.ts', { eager: true }),
  providers: import.meta.glob('/app/api/*.ts', { eager: true }),
  pages: import.meta.glob('/app/pages/*.vue', { eager: true }),
  session,
  controls: { 'star-picker': StarPicker },
  panels: { 'supplier-note': SupplierNotePanel, 'supplier-notes': SupplierNotesPanel },
}).mount('#app')
```

`models` 收集 `model/` 下的全部 `.ts`（资源、视图与项目覆盖），`providers` 只收 `app/api/` 下一层，`pages` 只收 `app/pages/` 下一层的 `.vue`。子目录里的控件与面板由业务自己引入，框架不收集。

## 主题与样式

### 明暗主题

配置里的 `theme` 决定实例的主题：`'auto'` 跟随系统，`'light'` 或 `'dark'` 固定。也可以在实例外的任意祖先元素上写 `data-vsa-theme="dark"`，实例上的配置优先。

```ts
export default defineConfig({ title: '供应商后台', base: '/admin/', apiBase: '/api/', theme: 'auto' })
```

### 品牌色

样式令牌只定义在实例根节点 `.vsa-app` 上，不写 `:root`、`html`、`body`，不修改宿主的 `color-scheme`。换品牌时在自己的样式文件里覆盖 `.vsa-app` 上的变量：

```css
/* app/theme.css，在 app/main.ts 里引入 */
.vsa-app {
  --vsa-primary: #1f6f78;
  --vsa-primary-hover: #17585f;
  --vsa-primary-subtle: #e3f1f2;
  --vsa-on-primary: #ffffff;
  --vsa-link: #17585f;
}
```

建议只覆盖这五个品牌变量。替换色与 `--vsa-on-primary` 的对比度应不低于 4.5:1，开发模式下不达标时会在控制台给出警告。

### 可以直接使用的样式类

框架样式里下列类名可以在业务组件（自定义页面、面板、控件）里直接使用，明暗主题自动适配：

| 类名 | 用途 |
| --- | --- |
| `vsa-btn`，修饰 `vsa-btn--primary`、`--outline`、`--quiet`、`--danger`、`--danger-outline`、`--small` | 按钮 |
| `vsa-input` | 原生输入框与下拉框。给 `select` 直接添加此类，避免用 `background` 简写覆盖箭头。错误通过 `aria-invalid` 和 `aria-describedby` 关联 |
| `vsa-field`、`vsa-field__label`、`vsa-field__help`、`vsa-field__error`、`vsa-field__required` | 表单项的标签、说明与错误文字 |
| `vsa-notice`，修饰 `vsa-notice--success`、`--warning`、`--danger`、`--info`，内部 `vsa-notice__action`、`vsa-notice__id` | 提示块 |
| `vsa-tag`，修饰 `vsa-tag--success`、`--warning`、`--danger` | 状态标签 |
| `vsa-link` | 文字链接 |
| `vsa-num` | 数字、编号、金额的等宽字体 |
| `vsa-visually-hidden` | 只供读屏的文字 |
| `vsa-state`、`vsa-state__title`、`vsa-state__text`、`vsa-state__id` | 空态、错误与无权限的整块状态 |

### 设计变量

页面与自定义组件引用语义变量，不写死颜色。常用变量：

| 变量 | 用途 |
| --- | --- |
| `--vsa-bg`、`--vsa-surface`、`--vsa-sunken` | 页面背景、卡片表面、下沉色 |
| `--vsa-text`、`--vsa-text-2` | 正文与次要文字 |
| `--vsa-border`、`--vsa-divider` | 输入框描边、分隔线 |
| `--vsa-primary`、`--vsa-primary-hover`、`--vsa-primary-subtle`、`--vsa-on-primary`、`--vsa-link` | 品牌色 |
| `--vsa-success`、`--vsa-warning`、`--vsa-warning-bar`、`--vsa-danger` 及对应的 `-bg` 变量 | 状态色 |
| `--vsa-radius-input`、`--vsa-radius-card` | 圆角 |
| `--vsa-font-num` | 数字字体 |

完整的令牌表见 [UI 设计规范](ui-design.md#3-语义令牌)。
