/**
 * 资源定义与编译结果的公开类型。
 *
 * 这里只放纯类型，不依赖 Vue、DOM 或 Node；浏览器与 Node 两侧共享同一份契约。
 * 阶段 2 只开放列表场景（list）；筛选、表单、详情三个场景在阶段 3 加入，
 * 在那之前写出这些键会被编译器当作未知键拒绝，而不是静默忽略。
 */

/** 字段类型。每一种都在 core/format.ts 中有对应的列表格式化实现。 */
export type FieldKind = 'id' | 'text' | 'integer' | 'money' | 'enum' | 'boolean' | 'datetime'

/** 状态色调，对应设计令牌中的 success / warning / danger，neutral 为中性灰。 */
export type Tone = 'neutral' | 'success' | 'warning' | 'danger'

/** 列表场景投影：字段在表格中的表现。 */
export interface ListProjection {
  /** 列的最小宽度，单位 px，默认 120。表格比容器窄时各列按比例拉伸，比容器宽时横向滚动。 */
  readonly width?: number
  /** 对齐方式；不写时数字类（integer、money）右对齐，其余左对齐。 */
  readonly align?: 'left' | 'right'
}

interface FieldBase<Id extends string> {
  /** 稳定业务名。翻译、改文案、换列序都不得改变它。 */
  readonly id: Id
  readonly label: string
  /** 空值的显示文字，写明含义，例如“未分类”。默认“未填写”。 */
  readonly emptyText?: string
  readonly list?: ListProjection
}

/** 主键等不透明标识：一律按字符串处理，保留前导零。 */
export interface IdField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'id'
}

export interface TextField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'text'
}

export interface IntegerField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'integer'
}

/** 金额：接口传最小单位的整数，例如 4990 分表示 49.90 元。 */
export interface MoneyField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'money'
  /** ISO 4217 币种代码，例如 CNY。 */
  readonly currency: string
  /** 小数位数，即最小单位相对主单位的位数；人民币为 2。 */
  readonly scale: number
}

export interface EnumOption {
  /** 稳定值，与文案分离。 */
  readonly value: string
  readonly label: string
  readonly tone?: Tone
}

export interface EnumField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'enum'
  readonly options: readonly EnumOption[]
}

export interface BooleanField<Id extends string = string> extends FieldBase<Id> {
  readonly kind: 'boolean'
  readonly trueText?: string
  readonly falseText?: string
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
}

export interface ResourceDef<F extends readonly FieldDef[] = readonly FieldDef[]> {
  /** 全局唯一且稳定的资源标识，小写字母开头，可含数字与连字符。 */
  readonly id: string
  readonly label: string
  /** 主键字段的 id，必须是 kind 为 'id' 的字段。 */
  readonly identity: F[number]['id']
  readonly fields: F
  /** 数据提供器键，即 app/api/ 下的文件名（不含扩展名）。 */
  readonly provider: string
  readonly menu: MenuDef
}

/** 诊断错误码。每个码在 core/compile.ts、core/entries.ts 或 core/config.ts 中至少有一处产生点。 */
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

export interface CompiledColumn {
  readonly id: string
  readonly label: string
  readonly align: 'left' | 'right'
  readonly width: number | null
  readonly field: FieldDef
}

export interface CompiledResource {
  readonly id: string
  readonly label: string
  readonly identity: string
  readonly provider: string
  readonly file: string
  readonly menu: {
    readonly path: string
    readonly label: string
    readonly icon: MenuIcon
    readonly order: number
  }
  /** 列表场景的有序列。 */
  readonly columns: readonly CompiledColumn[]
}

export interface CompiledModel {
  /** 按菜单 order、再按资源 id 排序；与文件读取顺序无关。 */
  readonly resources: readonly CompiledResource[]
}

export type CompileResult =
  | { readonly ok: true; readonly model: CompiledModel; readonly diagnostics: readonly [] }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }
