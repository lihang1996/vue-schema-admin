/**
 * 资源定义与编译结果的公开类型。
 *
 * 这里只放纯类型，不依赖 Vue、DOM 或 Node；浏览器与 Node 两侧共享同一份契约。
 * 三种定义文件：model/<资源>/model.ts（资源）、model/<资源>/view/<名称>.ts（视图）、
 * model/<资源>/project/<项目>.ts（项目覆盖）。
 */

/** 字段类型。每一种都在 core/format.ts 中有对应的格式化实现，在 core/rules.ts 中有类型校验。 */
export type FieldKind = 'id' | 'text' | 'integer' | 'money' | 'enum' | 'boolean' | 'datetime'

/** 状态色调，对应设计令牌中的 success / warning / danger，neutral 为中性灰。 */
export type Tone = 'neutral' | 'success' | 'warning' | 'danger'

/** 筛选运算符。每种字段类型只允许其中一部分，见 core/scene.ts 的 FILTER_OPS。 */
export type FilterOp = 'eq' | 'contains' | 'in' | 'between' | 'gte' | 'lte'

/** 筛选场景投影。不声明表示该字段不出现在筛选中。 */
export interface FilterProjection {
  readonly op: FilterOp
  /** 提交筛选时必须填写。只约束筛选表单，不影响列表首次打开。 */
  readonly required?: boolean
  /**
   * 敏感条件（手机号、客户姓名等自由输入）：只保存在页面内存，不写进地址栏，
   * 刷新或分享链接后不恢复。默认 false，条件写进地址栏，前进后退可恢复。
   */
  readonly sensitive?: boolean
}

/** 列表场景投影：字段在表格中的表现。写 false 表示不出现在列表中。 */
export interface ListProjection {
  /** 列的最小宽度，单位 px，默认 120。表格比容器窄时各列按比例拉伸，比容器宽时横向滚动。 */
  readonly width?: number
  /** 对齐方式；不写时数字类（integer、money）右对齐，其余左对齐。 */
  readonly align?: 'left' | 'right'
  /** 是否允许按该列排序，默认 false。 */
  readonly sortable?: boolean
}

/** 字段在新增表单中的状态。 */
export type CreateMode = 'editable' | 'hidden'
/** 字段在编辑表单中的状态。 */
export type EditMode = 'editable' | 'readonly' | 'hidden'

/** 新增与编辑两个场景共用的表单投影。写 false 表示两个表单都不出现。 */
export interface FormProjection {
  /** 栅格宽度（24 等分），默认 12。 */
  readonly span?: 6 | 8 | 12 | 24
  /** 表单中必填。true 为新增与编辑都必填；'create' / 'edit' 只在该场景必填。不影响筛选。 */
  readonly required?: boolean | 'create' | 'edit'
  /** 默认：主键为 hidden，其余为 editable。 */
  readonly create?: CreateMode
  /** 默认：主键为 readonly，其余为 editable。 */
  readonly edit?: EditMode
  /** 联动：本字段依赖的其他字段 id。依赖字段变化时本字段被清空并重新校验。不得成环。 */
  readonly dependsOn?: readonly string[]
  /** 字段下方的说明文字。 */
  readonly help?: string
  /** 表单区块标题；同一区块的字段排在一起，抽屉顶部生成区块锚点。不写时归入「基本信息」。 */
  readonly group?: string
  /** 自定义控件键：在 createAdminApp 的 controls 中注册。不写时按字段类型使用内置控件。 */
  readonly control?: string
}

/** 详情场景投影。写 false 表示详情中不出现。 */
export interface DetailProjection {
  /** 分组标题；不写的字段归入无标题的首组。 */
  readonly group?: string
}

/** 字段级能力：不可读的字段从筛选、列表、表单、详情中移除；可读不可写的字段在编辑中只读。 */
export interface FieldAbility {
  /** 查看该字段所需的能力键，例如 product.cost.read。 */
  readonly read?: string
  /** 修改该字段所需的能力键，例如 product.price.write。 */
  readonly write?: string
}

/**
 * 字段规则（前端 8 类：必填、类型、最小、最大、最短、最长、格式、枚举成员）。
 * 必填写在 form.required / filter.required；类型与枚举成员由 kind 决定；其余写在这里。
 */
export interface FieldRules {
  /** integer、money（最小单位）的下限，含边界。 */
  readonly min?: number
  /** integer、money（最小单位）的上限，含边界。 */
  readonly max?: number
  /** id、text 的最短长度。 */
  readonly minLength?: number
  /** id、text 的最长长度。 */
  readonly maxLength?: number
  /** id、text 的格式，正则源码，整体匹配。 */
  readonly pattern?: string
  /** pattern 不匹配时的提示文字。 */
  readonly patternMessage?: string
}

interface FieldBase<Id extends string> {
  /** 稳定业务名。翻译、改文案、换列序都不得改变它。 */
  readonly id: Id
  readonly label: string
  /** 空值的显示文字，写明含义，例如“未分类”。默认“未填写”。 */
  readonly emptyText?: string
  readonly filter?: FilterProjection
  readonly list?: ListProjection | false
  readonly form?: FormProjection | false
  readonly detail?: DetailProjection | false
  readonly rules?: FieldRules
  readonly ability?: FieldAbility
}

/** 主键等不透明标识：一律按字符串处理，保留前导零。 */
export interface IdField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'id'
  readonly default?: string
}

export interface TextField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'text'
  readonly default?: string
}

export interface IntegerField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'integer'
  readonly default?: number
}

/** 金额：接口传最小单位的整数，例如 4990 分表示 49.90 元。 */
export interface MoneyField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'money'
  /** ISO 4217 币种代码，例如 CNY。 */
  readonly currency: string
  /** 小数位数，即最小单位相对主单位的位数；人民币为 2。 */
  readonly scale: number
  /** 最小单位的整数。 */
  readonly default?: number
}

export interface EnumOption {
  /** 稳定值，与文案分离。 */
  readonly value: string
  readonly label: string
  readonly tone?: Tone
}

export interface EnumField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'enum'
  /**
   * 静态选项。source 为 'provider' 时可写空数组，选项由数据提供器的 options[字段 id] 按依赖字段加载，
   * 这里列出的选项只用于列表与详情显示文案。
   */
  readonly options: readonly EnumOption[]
  /** 多选：值为选项值数组，清空时提交空数组。 */
  readonly multiple?: boolean
  /** 候选值来源。'provider'：随 form.dependsOn 的取值从数据提供器加载，旧请求的结果被丢弃。 */
  readonly source?: 'static' | 'provider'
  readonly default?: string | readonly string[]
}

export interface BooleanField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'boolean'
  readonly trueText?: string
  readonly falseText?: string
  readonly default?: boolean
}

/** 带时区偏移的时间点，接口传 ISO 8601 字符串。 */
export interface DateTimeField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'datetime'
}

export type FieldDef<Id extends string = string> =
  | IdField<Id>
  | TextField<Id>
  | IntegerField<Id>
  | MoneyField<Id>
  | EnumField<Id>
  | BooleanField<Id>
  | DateTimeField<Id>

/** 内置菜单图标名。 */
export type MenuIcon = 'home' | 'box' | 'truck' | 'users' | 'chart' | 'list'

export interface MenuDef {
  /** 路由路径，以 / 开头，全局唯一。 */
  readonly path: string
  /** 菜单文字；不写时使用资源的 label。 */
  readonly label?: string
  readonly icon?: MenuIcon
  /** 排序值，越小越靠前；相同时按资源 id 排序。默认 0。 */
  readonly order?: number
  /** 上级菜单：另一个资源的 id。不得成环。 */
  readonly parent?: string
  /** 查看该资源所需的能力键，例如 product.view。不写表示登录即可查看。 */
  readonly ability?: string
}

/** 动作出现的位置：行内、批量（作用于选中行）、页面级。 */
export type ActionScope = 'row' | 'batch' | 'page'

export interface ActionDef {
  /** 资源内唯一的稳定标识。 */
  readonly id: string
  readonly label: string
  readonly scope: ActionScope
  /** 权限键（能力），由宿主把角色映射为能力，例如 product.adjustStock。 */
  readonly ability: string
  /** 执行前的确认文案；写明结果，例如「确认停用该商品」。 */
  readonly confirm?: string
  /** 危险操作（删除、停用），按钮使用危险色。 */
  readonly danger?: boolean
  /**
   * 动作面板键：需要填写参数、先预览再确认的动作（如调整库存）由业务组件实现，
   * 框架打开对话框承载它，负责焦点、失效查询与回执提示。组件在 createAdminApp({ panels }) 中注册。
   * 只用于 row 与 page 动作。
   */
  readonly panel?: string
}

export interface ResourceDef<F extends readonly FieldDef[] = readonly FieldDef[]> {
  /** 全局唯一且稳定的资源标识，小写字母开头，可含数字与连字符。 */
  readonly id: string
  readonly label: string
  /** 主键字段的 id，必须是 kind 为 'id' 的字段。NoInfer：只从 fields 推断，写错时在编译期报错。 */
  readonly identity: NoInfer<F[number]['id']>
  readonly fields: F
  /** 数据提供器键，即 app/api/ 下的文件名（不含扩展名）。 */
  readonly provider: string
  readonly menu: MenuDef
  readonly actions?: readonly ActionDef[]
  /**
   * 自定义页面键，即业务项目 app/pages/ 下的 .vue 文件名（不含扩展名）。
   * 声明后菜单打开该页面，默认列表、筛选与编辑抽屉都不加载。
   */
  readonly page?: string
  /** 详情页侧列的面板键（如库存流水与回执），组件在 createAdminApp({ panels }) 中注册。 */
  readonly aside?: string
}

/** 视图中的一列：只写字段 id，或带列表投影的局部覆盖。 */
export type ViewColumnDef = string | { readonly id: string; readonly width?: number; readonly align?: 'left' | 'right' }

/** 视图：同一资源在某项任务下的列与动作子集，文件位于 model/<资源>/view/<名称>.ts。 */
export interface ViewDef {
  /** 资源内唯一；main 保留给默认视图。 */
  readonly id: string
  readonly label: string
  /** 列表列，按此顺序显示。 */
  readonly columns: readonly ViewColumnDef[]
  /** 筛选字段子集；不写时沿用资源的全部筛选字段。 */
  readonly filters?: readonly string[]
  /** 动作子集；不写时沿用资源的全部动作。 */
  readonly actions?: readonly string[]
  /** 页签顺序，默认视图为 0，其余默认 100。 */
  readonly order?: number
}

/**
 * 字段覆盖：按 id 匹配基础字段，逐属性合并；写 null 表示删除该属性。
 * id 不存在于基础资源时视为新字段，必须写全 kind 与 label。
 */
export type FieldPatch = { readonly id: string } & { readonly [key: string]: unknown }

/** 动作覆盖：按 id 匹配，逐属性合并；不存在时视为新动作。 */
export type ActionPatch = { readonly id: string } & { readonly [key: string]: unknown }

/** 移动字段：放到某字段之后或之前，二者只写一个。 */
export type FieldMove = { readonly field: string; readonly after: string } | { readonly field: string; readonly before: string }

/**
 * 项目覆盖：某个项目（渠道、租户）对基础资源的差异，文件位于 model/<资源>/project/<项目>.ts，文件名即项目名。
 * 只能改文案、菜单展示、字段与动作；资源 id、主键、数据提供器、菜单路径不可覆盖。
 */
export interface ProjectDef {
  readonly label?: string
  readonly menu?: { readonly label?: string; readonly icon?: MenuIcon; readonly order?: number; readonly ability?: string }
  readonly fields?: readonly FieldPatch[]
  readonly actions?: readonly ActionPatch[]
  /** 显式移除；不能靠“不写”实现移除。 */
  readonly remove?: { readonly fields?: readonly string[]; readonly actions?: readonly string[] }
  /** 显式移动，按书写顺序依次执行。 */
  readonly move?: readonly FieldMove[]
}

/** 编译选项。 */
export interface CompileOptions {
  /** 选用的项目名；null 或不写表示只用基础定义。 */
  readonly project?: string | null
  /** 可用的自定义页面键（app/pages/<键>.vue）。不传表示不检查 page 引用。 */
  readonly pageKeys?: readonly string[]
}

/** 诊断错误码。每个码在 core/ 或 server/ 中至少有一处产生点，并有对应测试。 */
export type DiagnosticCode =
  | 'VSA_E_NOT_OBJECT'
  | 'VSA_E_MISSING_KEY'
  | 'VSA_E_UNKNOWN_KEY'
  | 'VSA_E_TYPE'
  | 'VSA_E_INVALID_VALUE'
  | 'VSA_E_DUPLICATE_ID'
  | 'VSA_E_IDENTITY'
  | 'VSA_E_PROVIDER_NOT_FOUND'
  | 'VSA_E_MENU_PATH'
  | 'VSA_E_MODEL_FILE'
  | 'VSA_E_PROVIDER_FILE'
  | 'VSA_E_PROVIDER_INVALID'
  | 'VSA_E_CONFIG'
  | 'VSA_E_UNKNOWN_REF'
  | 'VSA_E_CYCLE'
  | 'VSA_E_PROJECT_NOT_FOUND'
  | 'VSA_E_OVERRIDE_FORBIDDEN'
  | 'VSA_E_OVERRIDE_CONFLICT'
  | 'VSA_E_OVERRIDE_RESIDUE'
  | 'VSA_E_CONTROL_NOT_FOUND'
  | 'VSA_E_PAGE_NOT_FOUND'
  | 'VSA_E_PAGE_FILE'
  | 'VSA_E_PANEL_NOT_FOUND'
  // 以下由可选服务端（server/）产生
  | 'VSA_E_SERVER_FILE'
  | 'VSA_E_DUPLICATE_NAME'
  | 'VSA_E_ENV_NOT_FOUND'
  | 'VSA_E_MIDDLEWARE_NOT_FOUND'
  | 'VSA_E_HANDLER_NOT_FOUND'
  | 'VSA_E_SCHEMA_NOT_FOUND'
  | 'VSA_E_SCHEMA_UNUSED'
  | 'VSA_E_ROUTE_CONFLICT'
  | 'VSA_E_ROUTE_INVALID'

export interface Diagnostic {
  readonly code: DiagnosticCode
  /** 相对项目根目录的文件路径，例如 model/product/model.ts。 */
  readonly file: string
  /** 出错位置的字段路径，例如 fields[2].list.align；整个文件出错时为空字符串。 */
  readonly path: string
  readonly message: string
  /** 修复建议。 */
  readonly hint: string
  /** 可能的正确取值，最多 3 个。 */
  readonly candidates: readonly string[]
}

/** 待编译的一份模型文件。 */
export interface ModelEntry {
  readonly file: string
  /** 文件的默认导出，在边界处按 unknown 校验。 */
  readonly value: unknown
}

/** 表单与筛选使用的内置控件键。阶段 5 的控件注册表按此键分配控件。 */
export type ControlKey = 'text' | 'integer' | 'money' | 'select' | 'multi-select' | 'switch' | 'datetime' | 'range'

export interface CompiledColumn {
  readonly id: string
  readonly label: string
  readonly align: 'left' | 'right'
  readonly width: number | null
  readonly sortable: boolean
  readonly field: FieldDef
}

export interface FilterPlanItem {
  readonly id: string
  readonly label: string
  readonly op: FilterOp
  readonly required: boolean
  readonly sensitive: boolean
  readonly control: ControlKey
  readonly field: FieldDef
}

export interface FormPlanItem {
  readonly id: string
  readonly label: string
  readonly mode: 'editable' | 'readonly'
  readonly required: boolean
  readonly span: 6 | 8 | 12 | 24
  /** 内置控件键，或 form.control 指定的自定义控件键。 */
  readonly control: ControlKey | (string & {})
  /** 区块标题。 */
  readonly group: string
  /** 新增时的默认值；没有默认值时为 undefined。 */
  readonly default: unknown
  readonly dependsOn: readonly string[]
  readonly help: string | null
  /** 因缺少能力而只读时为所需能力键，否则为 null。 */
  readonly lock: string | null
  readonly field: FieldDef
}

export interface FormPlan {
  readonly fields: readonly FormPlanItem[]
  /** 可写集合：提交时只允许包含这些字段。 */
  readonly writable: readonly string[]
}

export interface DetailGroup {
  /** 无标题的首组为 null。 */
  readonly label: string | null
  readonly fields: readonly FieldDef[]
}

/** 五场景的静态计划。 */
export interface ScenePlan {
  readonly filter: readonly FilterPlanItem[]
  readonly list: readonly CompiledColumn[]
  readonly create: FormPlan
  readonly edit: FormPlan
  readonly detail: readonly DetailGroup[]
}

export interface CompiledAction {
  readonly id: string
  readonly label: string
  readonly scope: ActionScope
  readonly ability: string
  readonly confirm: string | null
  readonly danger: boolean
  readonly panel: string | null
}

export interface CompiledView {
  readonly id: string
  readonly label: string
  /** 由资源默认派生的主视图。 */
  readonly main: boolean
  readonly order: number
  /** 定义所在文件；主视图为资源文件。 */
  readonly file: string
  readonly columns: readonly CompiledColumn[]
  readonly filters: readonly FilterPlanItem[]
  readonly actions: readonly CompiledAction[]
  /**
   * 本视图允许框架自动提供的动作（资源没有声明 create / edit、provider 实现了对应方法时）。
   * 主视图与没写 actions 的视图两者都有；写了 actions 的视图只有其中列出的。
   */
  readonly implicit: readonly ImplicitAction[]
}

/** 框架可以自动提供的动作。 */
export type ImplicitAction = 'create' | 'edit'

export interface CompiledResource {
  readonly id: string
  readonly label: string
  readonly identity: string
  readonly provider: string
  readonly file: string
  /** 应用的项目覆盖；只用基础定义时为 null。 */
  readonly project: string | null
  readonly menu: {
    readonly path: string
    readonly label: string
    readonly icon: MenuIcon
    readonly order: number
    readonly parent: string | null
    readonly ability: string | null
  }
  /** 合并项目覆盖后的字段，按最终顺序。 */
  readonly fields: readonly FieldDef[]
  /** 来源记录：字段 id → 属性名 → 定义该属性的文件。动作记在 action:<id> 下，资源级属性记在 $resource 下。 */
  readonly sources: Readonly<Record<string, Readonly<Record<string, string>>>>
  readonly scenes: ScenePlan
  readonly actions: readonly CompiledAction[]
  /** 主视图在前，其余按 order 再按 id 排序。 */
  readonly views: readonly CompiledView[]
  /** 自定义页面键；null 表示使用默认资源页。 */
  readonly page: string | null
  /** 详情页侧列的面板键；没有侧列时为 null。 */
  readonly aside: string | null
}

export interface CompiledModel {
  /** 按菜单 order、再按资源 id 排序；与文件读取顺序无关。 */
  readonly resources: readonly CompiledResource[]
  /** 模型中出现过的全部项目名，已排序。 */
  readonly projects: readonly string[]
}

export type CompileResult =
  | { readonly ok: true; readonly model: CompiledModel; readonly diagnostics: readonly [] }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }
