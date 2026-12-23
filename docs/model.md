# 模型：字段、场景、动作与视图

[返回 README](../README.md) · [快速开始](getting-started.md) · [数据提供器](data-provider.md) · [身份与权限](auth.md)

模型回答“这个资源有哪些字段，每个字段在筛选、列表、新增、编辑、详情里长什么样”。菜单、路由和页面都由模型编译出来，不需要再写页面文件。

## 三个概念

| 概念 | 文件 | 说明 |
| --- | --- | --- |
| 资源（resource） | `model/<资源>/model.ts` | 一类业务对象：主键、字段、菜单与动作 |
| 视图（view） | `model/<资源>/view/<名称>.ts` | 同一资源在某项任务下的列、筛选与动作子集 |
| 项目覆盖（project） | `model/<资源>/project/<项目>.ts` | 某个渠道或租户对基础资源的差异 |

每个文件默认导出一个定义函数：`defineResource`、`defineView`、`defineProject`，都从根入口 `@lh199.123/vue-schema-admin` 导入。定义函数只做类型收窄，真正的校验由编译完成，浏览器和 `vsa check` 得到同一份诊断。

## 完整示例

下面是[快速开始](getting-started.md)里供应商模型的完整版本：11 个字段、6 个动作、一个详情侧列。自定义控件 `star-picker`、动作面板 `supplier-note` 与侧列 `supplier-notes` 的写法见[自定义与主题](customization.md)。

```ts file=model/supplier/model.ts
import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'supplier',
  label: '供应商',
  identity: 'id',
  provider: 'supplier',
  menu: { path: '/suppliers', icon: 'truck', ability: 'supplier.view' },
  // 详情页右侧的侧列：列出这条供应商的备注，组件在 createAdminApp({ panels }) 中注册
  aside: 'supplier-notes',
  actions: [
    { id: 'create', label: '新建供应商', scope: 'page', ability: 'supplier.create' },
    { id: 'edit', label: '编辑', scope: 'row', ability: 'supplier.edit' },
    { id: 'add-note', label: '添加备注', scope: 'row', ability: 'supplier.note', panel: 'supplier-note' },
    { id: 'deactivate', label: '停用', scope: 'row', ability: 'supplier.edit', danger: true, confirm: '停用后不能下新的采购单，可以随时重新启用。' },
    { id: 'activate', label: '启用', scope: 'batch', ability: 'supplier.edit', confirm: '启用选中的供应商。' },
    { id: 'remove', label: '删除', scope: 'row', ability: 'supplier.remove', danger: true, confirm: '删除后不能恢复。' },
  ],
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 110 } },
    {
      id: 'name',
      kind: 'text',
      label: '供应商名称',
      list: { width: 240, sortable: true },
      filter: { op: 'contains' },
      form: { required: true, span: 24, help: '营业执照上的全称' },
      rules: { maxLength: 60 },
    },
    {
      id: 'contact',
      kind: 'text',
      label: '联系人',
      list: false,
      // 敏感条件只保存在页面内存里，不写进地址栏
      filter: { op: 'contains', sensitive: true },
      form: { required: true, span: 12 },
      detail: { group: '联系方式' },
      rules: { maxLength: 20 },
    },
    {
      id: 'phone',
      kind: 'text',
      label: '联系电话',
      list: false,
      form: { required: true, span: 12 },
      detail: { group: '联系方式' },
      rules: { pattern: '1\\d{10}', patternMessage: '请填写 11 位手机号' },
    },
    {
      id: 'region',
      kind: 'enum',
      label: '地区',
      list: { width: 100 },
      filter: { op: 'eq' },
      form: { required: true, span: 12 },
      detail: { group: '联系方式' },
      options: [
        { value: 'east', label: '华东' },
        { value: 'south', label: '华南' },
        { value: 'north', label: '华北' },
      ],
    },
    {
      id: 'city',
      kind: 'enum',
      label: '城市',
      // 候选由数据提供器的 options.city 按地区加载；地区变化时城市被清空并重新校验
      source: 'provider',
      options: [],
      list: { width: 110 },
      form: { required: true, span: 12, dependsOn: ['region'] },
      detail: { group: '联系方式' },
    },
    {
      id: 'level',
      kind: 'integer',
      label: '供应商等级',
      default: 3,
      list: { width: 110 },
      filter: { op: 'eq' },
      // 自定义控件：app/widgets/star-picker.vue，在 createAdminApp({ controls }) 中注册
      form: { control: 'star-picker', span: 12, help: '1 到 5 星，采购部每季度评定' },
      detail: { group: '合作情况' },
      rules: { min: 1, max: 5 },
    },
    {
      id: 'annualAmount',
      kind: 'money',
      label: '年合作金额',
      currency: 'CNY',
      scale: 2,
      list: { width: 130, sortable: true },
      filter: { op: 'between' },
      form: { required: true, span: 12 },
      detail: { group: '合作情况' },
      rules: { min: 0 },
      // 没有这个能力的用户能看，但编辑时只读
      ability: { write: 'supplier.amount.write' },
    },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      list: { width: 100 },
      filter: { op: 'in' },
      // 状态只能通过「启用」「停用」动作改变，不进表单
      form: false,
      detail: { group: '合作情况' },
      options: [
        { value: 'active', label: '合作中', tone: 'success' },
        { value: 'inactive', label: '已停用' },
      ],
    },
    {
      id: 'createdAt',
      kind: 'datetime',
      label: '合作开始日期',
      list: { width: 160, sortable: true },
      filter: { op: 'between' },
      form: false,
      detail: { group: '合作情况' },
    },
    { id: 'noteCount', kind: 'integer', label: '备注数', list: { width: 90 }, form: false, detail: false },
  ],
})
```

## 资源

| 键 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 全局唯一且稳定，小写字母开头，可含数字与连字符。改名会让菜单路径、权限和缓存失效 |
| `label` | 是 | 资源名称，用于菜单、页面标题和按钮文字 |
| `identity` | 是 | 主键字段的 `id`，该字段的 `kind` 必须是 `id`。写错时类型检查直接报错 |
| `provider` | 是 | 数据提供器的键，即 `app/api/` 下的文件名（不含扩展名） |
| `menu` | 是 | 菜单与路由：`path`（以 `/` 开头，全局唯一）、`label`、`icon`、`order`、`parent`（另一个资源的 `id`）、`ability`（查看所需的能力） |
| `fields` | 是 | 字段数组，至少一个 |
| `actions` | 否 | 动作数组，见下文 |
| `page` | 否 | 自定义页面键，即 `app/pages/<键>.vue` 的文件名。声明后菜单打开该页面，默认列表不再加载 |
| `aside` | 否 | 详情页侧列的面板键，组件在 `createAdminApp({ panels })` 中注册 |

内置菜单图标：`home`、`box`、`truck`、`users`、`chart`、`list`。

每个默认资源页还有一条详情路由 `<菜单路径>/<主键>`。主键一律按字符串处理，`00123` 与 `123` 是两条不同的记录。

## 字段类型

每个字段都有 `id`、`kind`、`label`。`id` 是稳定的业务名，翻译、改文案、换列序都不要改它。

| `kind` | 含义 | 取值 | 额外的键 |
| --- | --- | --- | --- |
| `id` | 不透明标识 | 字符串，保留前导零 | `default` |
| `text` | 文本 | 字符串 | `default` |
| `integer` | 整数 | 数字，`0` 是合法值，不等于未填 | `default` |
| `money` | 金额 | 最小单位的整数，`4990` 表示 ¥49.90 | `currency`（ISO 4217，如 `CNY`）、`scale`（小数位数，0 到 6）、`default` |
| `enum` | 枚举 | 选项的 `value`，多选时为 `value` 数组 | `options`（`{ value, label, tone? }`）、`multiple`、`source`、`default` |
| `boolean` | 布尔 | `true` / `false`，筛选“否”提交 `false` | `trueText`、`falseText`、`default` |
| `datetime` | 时间点 | 带时区偏移的 ISO 8601 字符串 | 无 |

所有类型都可以写 `emptyText`（空值的显示文字，默认“未填写”）、`rules` 与 `ability`。

| 键 | 适用类型 | 说明 |
| --- | --- | --- |
| `rules.min` / `rules.max` | `integer`、`money` | 下限与上限，含边界；金额按最小单位 |
| `rules.minLength` / `rules.maxLength` | `id`、`text` | 长度限制 |
| `rules.pattern` / `rules.patternMessage` | `id`、`text` | 正则源码，整体匹配，不需要写 `^` 与 `$`；不匹配时显示 `patternMessage` |
| `ability.read` / `ability.write` | 全部 | 查看与修改该字段所需的能力键，见[身份与权限](auth.md) |

枚举选项的 `tone` 取 `neutral`、`success`、`warning`、`danger`，在列表和详情里显示为对应颜色的标签。`source: 'provider'` 表示候选由数据提供器加载，此时 `options` 可以是空数组，只用于列表和详情的显示文案。

## 五个场景

字段在筛选、列表、新增与编辑、详情里的表现叫“投影”。不声明某个场景，这个字段就不出现在该场景里。

### 筛选 `filter`

| 键 | 说明 |
| --- | --- |
| `op` | 运算符，必填 |
| `required` | 提交筛选时必须填写。只约束筛选，不影响列表首次打开 |
| `sensitive` | 敏感条件只保存在页面内存，不写进地址栏，刷新或分享链接后不恢复 |

每种类型允许的运算符：

| 类型 | 运算符 | 交给提供器的值 |
| --- | --- | --- |
| `id` | `eq`、`in` | 字符串；`in` 为字符串数组 |
| `text` | `eq`、`contains` | 字符串 |
| `integer`、`money` | `eq`、`gte`、`lte`、`between` | 整数；`between` 为 `{ from, to }`，缺的一端为 `null` |
| `enum` | `eq`、`in` | 选项值；`in` 为选项值数组 |
| `boolean` | `eq` | `true` 或 `false` |
| `datetime` | `gte`、`lte`、`between` | `{ from, to }`，业务时区下的左闭右开区间，一端可为 `null` |

### 列表 `list`

写 `false` 表示不出现在列表里。

| 键 | 说明 |
| --- | --- |
| `width` | 列的最小宽度（像素，40 到 1200），默认 120 |
| `align` | `left` 或 `right`；不写时整数与金额右对齐 |
| `sortable` | 允许点击表头排序，默认 `false` |

### 表单 `form`

新增与编辑共用一份声明，写 `false` 表示两个表单都不出现。

| 键 | 说明 |
| --- | --- |
| `required` | `true` 表示新增与编辑都必填；`'create'` 或 `'edit'` 只在该场景必填 |
| `create` | 新增时的状态：`editable`（默认）或 `hidden`。主键默认 `hidden` |
| `edit` | 编辑时的状态：`editable`（默认）、`readonly` 或 `hidden`。主键默认 `readonly` |
| `span` | 栅格宽度：`6`、`8`、`12` 或 `24`，默认 `12` |
| `group` | 表单区块标题，默认“基本信息”；抽屉顶部为每个区块生成锚点 |
| `help` | 字段下方的说明文字 |
| `dependsOn` | 联动：依赖字段的 `id` 数组。依赖变化时本字段被清空并重新校验，不得成环 |
| `control` | 自定义控件键，在 `createAdminApp({ controls })` 中注册；不写时按类型使用内置控件 |

只读字段不参与必填校验。编辑只提交相对打开时有变化的字段，没有变化时不发请求。

### 详情 `detail`

| 键 | 说明 |
| --- | --- |
| `group` | 分组标题；不写的字段归入无标题的首组 |

### 默认表现

| 字段 | 筛选 | 列表 | 新增 | 编辑 | 详情 |
| --- | --- | --- | --- | --- | --- |
| 主键（`kind: 'id'` 且是 `identity`） | 不出现 | 左对齐文本 | 隐藏 | 只读 | 显示 |
| 其他字段 | 不出现 | 文本（枚举为标签，金额按币种格式化） | 可编辑 | 可编辑 | 显示 |

## 动作

```ts
{ id: 'deactivate', label: '停用', scope: 'row', ability: 'supplier.edit', danger: true, confirm: '停用后不能下新的采购单，可以随时重新启用。' }
```

| 键 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 资源内唯一。`create`、`edit`、`remove` 是保留 id，见下文 |
| `label` | 是 | 按钮文字 |
| `scope` | 是 | `row`（行内）、`batch`（作用于本页选中的行）、`page`（页面右上角） |
| `ability` | 是 | 所需的能力键，没有这个能力的用户看不到该动作 |
| `confirm` | 否 | 执行前的确认文案，写明结果 |
| `danger` | 否 | 危险操作使用危险色 |
| `panel` | 否 | 动作面板键：需要填写参数或先预览再确认的动作由业务组件实现，只用于 `row` 与 `page` |

保留 id 的行为：

| id | 行为 |
| --- | --- |
| `create` | 打开新建抽屉。模型没有声明它、而数据提供器实现了 `create` 时，框架自动提供 |
| `edit` | 打开编辑抽屉。模型没有声明它、而提供器实现了 `getOne` 与 `update` 时自动提供 |
| `remove` | 调用提供器的 `remove`。必须显式声明才出现 |

其他 id 的动作由数据提供器的 `actions[<id>]` 执行。声明了 `create` 或 `edit` 就以声明为准：可以给它加上 `ability`，没有能力的用户不会看到，框架也不会再自动补上。

带 `confirm` 或 `danger` 的动作先弹出确认框；批量动作逐条执行，分开显示成功与失败的数量，失败项保持选中，可以只重试失败的项。断网或超时的写入标记为“结果尚未确认”，不会自动重放。

## 视图

同一资源可以有不同的用法。视图只挑选列、筛选与动作，不重复定义字段。

```ts file=model/supplier/view/audit.ts
import { defineView } from '@lh199.123/vue-schema-admin'

/** 资质复核：只看等级、金额与状态，只能停用。 */
export default defineView({
  id: 'audit',
  label: '资质复核',
  order: 10,
  columns: ['id', 'name', 'level', 'annualAmount', 'status'],
  filters: ['status', 'region'],
  actions: ['deactivate'],
})
```

| 键 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 资源内唯一；`main` 保留给默认视图 |
| `label` | 是 | 页签文字 |
| `columns` | 是 | 字段 `id` 数组，或 `{ id, width?, align? }` 做局部覆盖 |
| `filters` | 否 | 筛选字段的子集；不写时沿用资源的全部筛选字段 |
| `actions` | 否 | 动作的子集，可以写框架提供的 `create`、`edit`；不写时沿用资源的全部动作 |
| `order` | 否 | 页签顺序，默认 100；默认视图为 0 |

资源有多个视图时，列表上方出现页签。写了 `actions` 的视图只保留其中列出的自动动作；发起列表请求时，提供器会收到 `query.view`（默认视图为 `main`），可以据此加上该视图特有的默认条件。

## 项目覆盖

同一个资源在不同渠道或租户下需要不同的列与动作时，不用复制模型，写一份项目覆盖。按配置里的 `project` 选用一份，不同项目之间互不合并。

```ts file=model/supplier/project/north.ts
import { defineProject } from '@lh199.123/vue-schema-admin'

/** 华北项目：改称“合作方”，不显示联系方式，城市排到地区前面，增加“结算方式”。 */
export default defineProject({
  label: '合作方',
  fields: [
    { id: 'name', label: '合作方名称' },
    { id: 'settlement', kind: 'enum', label: '结算方式', form: { span: 12 }, options: [
      { value: 'monthly', label: '月结' },
      { value: 'prepay', label: '预付' },
    ] },
  ],
  remove: { fields: ['contact', 'phone'] },
  move: [{ field: 'city', before: 'region' }],
})
```

| 键 | 说明 |
| --- | --- |
| `label` | 覆盖资源名称 |
| `menu` | 覆盖菜单的 `label`、`icon`、`order`、`ability` |
| `fields` | 按 `id` 匹配基础字段，只写要改的属性；写 `null` 删除该属性。`id` 不存在时视为新字段，必须写全 `kind` 与 `label` |
| `actions` | 按 `id` 匹配动作，规则同上 |
| `remove` | 显式移除：`{ fields: [...], actions: [...] }`。不能靠“不写”来移除 |
| `move` | 显式移动：`{ field, after }` 或 `{ field, before }`，按书写顺序执行 |

不能覆盖的内容：资源的 `id`、`identity`、`provider`、`menu.path`，以及主键字段本身。合并后不能残留不相容的配置，例如把 `kind` 从 `money` 改成 `integer` 却留着 `currency`，此时报 `VSA_E_OVERRIDE_RESIDUE` 并提示写 `currency: null`。

选用方式是在配置里写 `project`（下面是[快速开始](getting-started.md)里那份配置加上 `project` 的样子）：

```ts file=config/config.default.ts
import { defineConfig } from '@lh199.123/vue-schema-admin'

export default defineConfig({
  title: '供应商后台',
  base: '/admin/',
  apiBase: '/api/',
  project: 'north',
})
```

`vsa check` 与 `vsa build` 会把模型里出现的每个项目都编译一遍，未选用的项目出错同样失败。

## 诊断

定义写错时不会静默忽略。每条诊断包含错误码、文件、字段路径、原因与修复建议，终端和浏览器的诊断页显示同一份内容。例如：

```text
[VSA_E_UNKNOWN_REF] model/supplier/model.ts › fields[5].form.dependsOn[0]
  联动引用了不存在的字段 "regin"
  你是不是想写：region
  修复：dependsOn 只能引用同一资源中声明过的字段
```

| 错误码 | 触发条件 |
| --- | --- |
| `VSA_E_UNKNOWN_KEY` | 出现了不允许的键 |
| `VSA_E_MISSING_KEY` | 缺少必填的键 |
| `VSA_E_TYPE`、`VSA_E_INVALID_VALUE` | 类型或取值不合法 |
| `VSA_E_DUPLICATE_ID` | 资源、字段、动作或视图的 `id` 重复 |
| `VSA_E_IDENTITY` | `identity` 指向的字段不存在，或不是 `kind: 'id'` |
| `VSA_E_PROVIDER_NOT_FOUND` | 找不到 `provider` 对应的 `app/api/<键>.ts` |
| `VSA_E_UNKNOWN_REF` | 引用了不存在的字段、动作、菜单上级或自定义页面 |
| `VSA_E_CYCLE` | 字段联动或菜单上级成环，输出完整路径 |
| `VSA_E_MENU_PATH` | 菜单路径重复 |
| `VSA_E_MODEL_FILE` | 模型文件不在约定的位置 |
| `VSA_E_CONTROL_NOT_FOUND` | `form.control` 写的控件没有注册 |
| `VSA_E_PANEL_NOT_FOUND` | `panel` 或 `aside` 写的面板没有注册 |
| `VSA_E_PROJECT_NOT_FOUND`、`VSA_E_OVERRIDE_FORBIDDEN`、`VSA_E_OVERRIDE_CONFLICT`、`VSA_E_OVERRIDE_RESIDUE` | 项目覆盖的选用与合并问题 |
| `VSA_E_CONFIG` | 配置键未知或取值不合法 |

只想在脚本或测试里使用编译能力时，可以从根入口导入 `compileModel` 与 `formatDiagnostic`：

```ts
import { compileModel, defineResource, formatDiagnostic } from '@lh199.123/vue-schema-admin'
import supplier from './model/supplier/model.ts'

const result = compileModel([{ file: 'model/supplier/model.ts', value: supplier }], ['supplier'])
if (!result.ok) console.error(result.diagnostics.map(formatDiagnostic).join('\n\n'))
else console.log(result.model.resources[0]?.scenes.list.map((column) => column.label))
```
