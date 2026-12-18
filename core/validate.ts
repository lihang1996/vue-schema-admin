/**
 * 结构校验：逐个文件检查键名、类型与取值。只看对象本身，不解析跨对象引用
 * （字段引用、联动、视图、菜单上级、provider 由 compile.ts 在建立索引后检查）。
 * 未知键、类型不符一律报告，不静默忽略；一次报告全部问题。
 */
import { createDiagnostic } from './diagnostic'
import type { Diagnostic, DiagnosticCode, FieldKind, FilterOp, MenuIcon, ProjectDef, ResourceDef, ViewDef } from './types'

export const FIELD_KINDS: readonly FieldKind[] = ['id', 'text', 'integer', 'money', 'enum', 'boolean', 'datetime']
export const MENU_ICONS: readonly MenuIcon[] = ['home', 'box', 'truck', 'users', 'chart', 'list']
export const FILTER_OPS: Readonly<Record<FieldKind, readonly FilterOp[]>> = {
  id: ['eq', 'in'],
  text: ['eq', 'contains'],
  integer: ['eq', 'gte', 'lte', 'between'],
  money: ['eq', 'gte', 'lte', 'between'],
  enum: ['eq', 'in'],
  boolean: ['eq'],
  datetime: ['gte', 'lte', 'between'],
}
const TONES = ['neutral', 'success', 'warning', 'danger'] as const

const RESOURCE_KEYS = ['id', 'label', 'identity', 'fields', 'provider', 'menu', 'actions', 'page', 'aside'] as const
const RESOURCE_REQUIRED = ['id', 'label', 'identity', 'fields', 'provider', 'menu'] as const
const MENU_KEYS = ['path', 'label', 'icon', 'order', 'parent', 'ability'] as const
const FIELD_BASE_KEYS = ['id', 'kind', 'label', 'emptyText', 'filter', 'list', 'form', 'detail', 'rules', 'ability'] as const
/** 各类型额外允许的键；default 只对有默认值语义的类型开放。 */
export const FIELD_EXTRA_KEYS: Readonly<Record<FieldKind, readonly string[]>> = {
  id: ['default'],
  text: ['default'],
  integer: ['default'],
  money: ['currency', 'scale', 'default'],
  enum: ['options', 'multiple', 'source', 'default'],
  boolean: ['trueText', 'falseText', 'default'],
  datetime: [],
}
const FIELD_REQUIRED_EXTRA: Readonly<Record<FieldKind, readonly string[]>> = {
  id: [],
  text: [],
  integer: [],
  money: ['currency', 'scale'],
  enum: ['options'],
  boolean: [],
  datetime: [],
}
const RULE_KEYS: Readonly<Record<FieldKind, readonly string[]>> = {
  id: ['minLength', 'maxLength', 'pattern', 'patternMessage'],
  text: ['minLength', 'maxLength', 'pattern', 'patternMessage'],
  integer: ['min', 'max'],
  money: ['min', 'max'],
  enum: [],
  boolean: [],
  datetime: [],
}
const FILTER_KEYS = ['op', 'required', 'sensitive'] as const
const LIST_KEYS = ['width', 'align', 'sortable'] as const
const FORM_KEYS = ['span', 'required', 'create', 'edit', 'dependsOn', 'help', 'group', 'control'] as const
const CONTROL_KEY = /^[a-z][a-z0-9-]*$/
const DETAIL_KEYS = ['group'] as const
const OPTION_KEYS = ['value', 'label', 'tone'] as const
const ACTION_KEYS = ['id', 'label', 'scope', 'ability', 'confirm', 'danger', 'panel'] as const
const ACTION_REQUIRED = ['id', 'label', 'scope', 'ability'] as const
const VIEW_KEYS = ['id', 'label', 'columns', 'filters', 'actions', 'order'] as const
const VIEW_COLUMN_KEYS = ['id', 'width', 'align'] as const
const PROJECT_KEYS = ['label', 'menu', 'fields', 'actions', 'remove', 'move'] as const
const PROJECT_MENU_KEYS = ['label', 'icon', 'order', 'ability'] as const
/** 项目覆盖不得改动的资源属性。 */
export const PROJECT_FORBIDDEN = ['id', 'identity', 'provider'] as const

export const RESOURCE_ID = /^[a-z][a-z0-9-]*$/
export const FIELD_ID = /^[A-Za-z_][A-Za-z0-9_]*$/
const ACTION_ID = /^[A-Za-z_][A-Za-z0-9_-]*$/
const ABILITY = /^[A-Za-z][A-Za-z0-9_.:-]*$/
const CURRENCY = /^[A-Z]{3}$/

export type Obj = Record<string, unknown>

export function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function join(path: string, key: string | number): string {
  if (typeof key === 'number') return `${path}[${key}]`
  return path ? `${path}.${key}` : key
}

/** 单个文件的校验上下文：收集诊断，并提供带类型收窄的读取方法。 */
export class Checker {
  readonly diagnostics: Diagnostic[] = []

  constructor(readonly file: string) {}

  report(code: DiagnosticCode, path: string, message: string, hint: string, near?: { value: string; options: readonly string[] }): void {
    this.diagnostics.push(createDiagnostic({ code, file: this.file, path, message, hint, ...(near ? { near } : {}) }))
  }

  /** 检查未知键与缺失的必填键。 */
  keys(obj: Obj, path: string, allowed: readonly string[], required: readonly string[]): void {
    const where = path || '定义'
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) {
        this.report('VSA_E_UNKNOWN_KEY', join(path, key), `未知键 "${key}"`, `${where} 只允许 ${allowed.join('、')}`, { value: key, options: allowed })
      }
    }
    for (const key of required) {
      if (obj[key] === undefined) this.report('VSA_E_MISSING_KEY', join(path, key), `缺少必填键 "${key}"`, `在 ${where} 中补上 ${key}`)
    }
  }

  string(obj: Obj, key: string, path: string, rule?: { pattern: RegExp; hint: string }): string | null {
    const value = obj[key]
    if (value === undefined || value === null) return null
    const at = join(path, key)
    if (typeof value !== 'string' || value.trim() === '') {
      this.report('VSA_E_TYPE', at, `${key} 必须是非空字符串`, `把 ${at} 改成非空字符串`)
      return null
    }
    if (rule && !rule.pattern.test(value)) {
      this.report('VSA_E_INVALID_VALUE', at, `${key} 的值 "${value}" 不符合格式`, rule.hint)
      return null
    }
    return value
  }

  integer(obj: Obj, key: string, path: string, min: number, max: number): number | null {
    const value = obj[key]
    if (value === undefined || value === null) return null
    const at = join(path, key)
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      this.report('VSA_E_INVALID_VALUE', at, `${key} 必须是 ${min} 到 ${max} 之间的整数`, `把 ${at} 改成 ${min}–${max} 的整数`)
      return null
    }
    return value
  }

  boolean(obj: Obj, key: string, path: string): boolean | null {
    const value = obj[key]
    if (value === undefined || value === null) return null
    if (typeof value !== 'boolean') {
      this.report('VSA_E_TYPE', join(path, key), `${key} 必须是 true 或 false`, `把 ${join(path, key)} 改成布尔值`)
      return null
    }
    return value
  }

  oneOf<T extends string | number>(obj: Obj, key: string, path: string, options: readonly T[]): T | null {
    const value = obj[key]
    if (value === undefined || value === null) return null
    const at = join(path, key)
    if (!(options as readonly unknown[]).includes(value)) {
      const shown = typeof value === 'string' ? value : JSON.stringify(value)
      this.report('VSA_E_INVALID_VALUE', at, `${key} 不支持取值 "${shown}"`, `${at} 只能是 ${options.join('、')}`, { value: String(value), options: options.map(String) })
      return null
    }
    return value as T
  }

  /** 字符串数组：检查类型、空值与重复。 */
  ids(obj: Obj, key: string, path: string): string[] | null {
    const value = obj[key]
    if (value === undefined || value === null) return null
    const at = join(path, key)
    if (!Array.isArray(value)) {
      this.report('VSA_E_TYPE', at, `${key} 必须是字符串数组`, `把 ${at} 改成 ['a', 'b'] 形式`)
      return null
    }
    const seen = new Set<string>()
    const out: string[] = []
    value.forEach((item, index) => {
      if (typeof item !== 'string' || item === '') {
        this.report('VSA_E_TYPE', join(at, index), '必须是非空字符串', `把 ${join(at, index)} 改成字段或动作的 id`)
        return
      }
      if (seen.has(item)) this.report('VSA_E_DUPLICATE_ID', join(at, index), `"${item}" 重复`, '同一列表中每个 id 只写一次')
      seen.add(item)
      out.push(item)
    })
    return out
  }

  /** 可选的嵌套对象；false 合法时传 allowFalse。返回对象或 null。 */
  section(obj: Obj, key: string, path: string, allowed: readonly string[], allowFalse: boolean): Obj | null {
    const value = obj[key]
    if (value === undefined || value === null || (allowFalse && value === false)) return null
    const at = join(path, key)
    if (!isObject(value)) {
      this.report('VSA_E_TYPE', at, `${key} 必须是对象${allowFalse ? '或 false' : ''}`, `把 ${at} 改成 { ${allowed.join(', ')} }${allowFalse ? ' 或 false' : ''}`)
      return null
    }
    this.keys(value, at, allowed, [])
    return value
  }
}

function checkOptions(c: Checker, raw: unknown, path: string, allowEmpty: boolean): void {
  if (raw === undefined || raw === null) return
  if (!Array.isArray(raw) || (raw.length === 0 && !allowEmpty)) {
    c.report('VSA_E_TYPE', path, 'options 必须是非空数组', `在 ${path} 中至少写一个 { value, label }`)
    return
  }
  const seen = new Set<string>()
  raw.forEach((option, index) => {
    const at = join(path, index)
    if (!isObject(option)) {
      c.report('VSA_E_TYPE', at, '选项必须是对象', `把 ${at} 改成 { value, label, tone? }`)
      return
    }
    c.keys(option, at, OPTION_KEYS, ['value', 'label'])
    const value = c.string(option, 'value', at)
    c.string(option, 'label', at)
    c.oneOf(option, 'tone', at, TONES)
    if (value !== null) {
      if (seen.has(value)) c.report('VSA_E_DUPLICATE_ID', join(at, 'value'), `选项值 "${value}" 重复`, '同一字段的选项值必须唯一')
      seen.add(value)
    }
  })
}

/**
 * 校验字段对象。full：完整字段（资源文件、项目里的新字段）；patch：项目覆盖，只校验写出的属性，
 * 值为 null 表示删除该属性。kind 不写时按 baseKind 判断允许的键。返回字段 id（无法确定时为 null）。
 */
export function checkField(c: Checker, raw: unknown, path: string, mode: 'full' | 'patch', baseKind?: FieldKind): string | null {
  if (!isObject(raw)) {
    c.report('VSA_E_TYPE', path, '字段必须是对象', `把 ${path} 改成 { id, kind, label }`)
    return null
  }
  const kind = c.oneOf(raw, 'kind', path, FIELD_KINDS) ?? (raw['kind'] === undefined || raw['kind'] === null ? (baseKind ?? null) : null)
  if (mode === 'full' && raw['kind'] === undefined) {
    c.report('VSA_E_MISSING_KEY', join(path, 'kind'), '缺少必填键 "kind"', `kind 只能是 ${FIELD_KINDS.join('、')}`)
  }
  if (mode === 'patch' && raw['kind'] === null) c.report('VSA_E_INVALID_VALUE', join(path, 'kind'), 'kind 不能删除', '改类型时写出新的 kind')
  // 改类型的补丁可以用 null 删除旧类型才有的属性。
  const removable = mode === 'patch' && baseKind ? FIELD_EXTRA_KEYS[baseKind].filter((key) => raw[key] === null) : []
  const allowed = [...FIELD_BASE_KEYS, ...(kind ? FIELD_EXTRA_KEYS[kind] : []), ...removable]
  const required = mode === 'full' ? ['id', 'label', ...(kind ? FIELD_REQUIRED_EXTRA[kind] : [])] : ['id']
  c.keys(raw, path, allowed, required)
  if (mode === 'patch') {
    for (const key of ['id', 'label', ...(kind ? FIELD_REQUIRED_EXTRA[kind] : [])]) {
      if (raw[key] === null) c.report('VSA_E_INVALID_VALUE', join(path, key), `${key} 是必填属性，不能删除`, `改写 ${key} 的值，或用 remove 移除整个字段`)
    }
  }
  const id = c.string(raw, 'id', path, { pattern: FIELD_ID, hint: '字段 id 以字母或下划线开头，只含字母、数字、下划线' })
  c.string(raw, 'label', path)
  c.string(raw, 'emptyText', path)

  const filter = c.section(raw, 'filter', path, FILTER_KEYS, false)
  if (filter) {
    const at = join(path, 'filter')
    if (filter['op'] === undefined) c.report('VSA_E_MISSING_KEY', join(at, 'op'), '缺少必填键 "op"', kind ? `${kind} 字段的筛选运算符只能是 ${FILTER_OPS[kind].join('、')}` : '写出筛选运算符')
    else if (kind) c.oneOf(filter, 'op', at, FILTER_OPS[kind])
    c.boolean(filter, 'required', at)
    c.boolean(filter, 'sensitive', at)
  }
  const list = c.section(raw, 'list', path, LIST_KEYS, true)
  if (list) {
    const at = join(path, 'list')
    c.integer(list, 'width', at, 40, 1200)
    c.oneOf(list, 'align', at, ['left', 'right'] as const)
    c.boolean(list, 'sortable', at)
  }
  const form = c.section(raw, 'form', path, FORM_KEYS, true)
  if (form) {
    const at = join(path, 'form')
    c.oneOf(form, 'span', at, [6, 8, 12, 24] as const)
    if (form['required'] !== undefined && form['required'] !== null && typeof form['required'] !== 'boolean') c.oneOf(form, 'required', at, ['create', 'edit'] as const)
    c.oneOf(form, 'create', at, ['editable', 'hidden'] as const)
    c.oneOf(form, 'edit', at, ['editable', 'readonly', 'hidden'] as const)
    c.ids(form, 'dependsOn', at)
    c.string(form, 'help', at)
    c.string(form, 'group', at)
    c.string(form, 'control', at, { pattern: CONTROL_KEY, hint: '控件键以小写字母开头，只含小写字母、数字与连字符，例如 org-picker' })
  }
  const ability = c.section(raw, 'ability', path, ['read', 'write'], false)
  if (ability) {
    const at = join(path, 'ability')
    c.string(ability, 'read', at, { pattern: ABILITY, hint: '能力键以字母开头，只含字母、数字与 _ . : -，例如 product.cost.read' })
    c.string(ability, 'write', at, { pattern: ABILITY, hint: '能力键以字母开头，只含字母、数字与 _ . : -，例如 product.price.write' })
  }
  const detail = c.section(raw, 'detail', path, DETAIL_KEYS, true)
  if (detail) c.string(detail, 'group', join(path, 'detail'))

  const rules = c.section(raw, 'rules', path, kind ? RULE_KEYS[kind] : [], false)
  if (rules) {
    const at = join(path, 'rules')
    for (const key of ['min', 'max'] as const) {
      const v = rules[key]
      if (v !== undefined && v !== null && (typeof v !== 'number' || !Number.isSafeInteger(v))) {
        c.report('VSA_E_TYPE', join(at, key), `${key} 必须是整数（金额按最小单位）`, `把 ${join(at, key)} 改成整数`)
      }
    }
    c.integer(rules, 'minLength', at, 0, 100_000)
    c.integer(rules, 'maxLength', at, 1, 100_000)
    c.string(rules, 'pattern', at)
    c.string(rules, 'patternMessage', at)
  }

  if (kind === 'money') {
    c.string(raw, 'currency', path, { pattern: CURRENCY, hint: '币种使用 3 位大写 ISO 4217 代码，例如 CNY' })
    c.integer(raw, 'scale', path, 0, 6)
  }
  if (kind === 'enum') {
    const source = c.oneOf(raw, 'source', path, ['static', 'provider'] as const)
    checkOptions(c, raw['options'], join(path, 'options'), source === 'provider')
    c.boolean(raw, 'multiple', path)
  }
  if (kind === 'boolean') {
    c.string(raw, 'trueText', path)
    c.string(raw, 'falseText', path)
  }
  return id
}

export function checkAction(c: Checker, raw: unknown, path: string, mode: 'full' | 'patch'): string | null {
  if (!isObject(raw)) {
    c.report('VSA_E_TYPE', path, '动作必须是对象', `把 ${path} 改成 { id, label, scope, ability }`)
    return null
  }
  c.keys(raw, path, ACTION_KEYS, mode === 'full' ? ACTION_REQUIRED : ['id'])
  if (mode === 'patch') {
    for (const key of ACTION_REQUIRED) {
      if (raw[key] === null) c.report('VSA_E_INVALID_VALUE', join(path, key), `${key} 是必填属性，不能删除`, `改写 ${key} 的值，或用 remove 移除整个动作`)
    }
  }
  const id = c.string(raw, 'id', path, { pattern: ACTION_ID, hint: '动作 id 以字母或下划线开头，只含字母、数字、下划线与连字符' })
  c.string(raw, 'label', path)
  c.oneOf(raw, 'scope', path, ['row', 'batch', 'page'] as const)
  c.string(raw, 'ability', path, { pattern: ABILITY, hint: '权限键以字母开头，只含字母、数字与 _ . : -，例如 product.adjustStock' })
  c.string(raw, 'confirm', path)
  c.boolean(raw, 'danger', path)
  const panel = c.string(raw, 'panel', path, { pattern: /^[a-z][a-z0-9-]*$/, hint: '面板键以小写字母开头，只含小写字母、数字与连字符' })
  if (panel !== null && raw['scope'] === 'batch') c.report('VSA_E_INVALID_VALUE', join(path, 'panel'), '批量动作不能使用面板', '面板一次只处理一条记录；把 scope 改成 row，或去掉 panel')
  return id
}

function checkList<T>(c: Checker, raw: unknown, path: string, each: (item: unknown, at: string) => T | null): T[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) {
    c.report('VSA_E_TYPE', path, `${path} 必须是数组`, `把 ${path} 改成数组`)
    return []
  }
  const out: T[] = []
  raw.forEach((item, index) => {
    const result = each(item, join(path, index))
    if (result !== null) out.push(result)
  })
  return out
}

/** 校验资源文件。成功时返回原对象（已逐键校验，结构与 ResourceDef 一致）。 */
export function checkResource(c: Checker, raw: unknown): ResourceDef | null {
  if (!isObject(raw)) {
    c.report('VSA_E_NOT_OBJECT', '', '文件的默认导出不是资源定义', '用 export default defineResource({ ... }) 导出资源')
    return null
  }
  const before = c.diagnostics.length
  c.keys(raw, '', RESOURCE_KEYS, RESOURCE_REQUIRED)
  c.string(raw, 'id', '', { pattern: RESOURCE_ID, hint: '资源 id 以小写字母开头，只含小写字母、数字与连字符' })
  c.string(raw, 'label', '')
  c.string(raw, 'provider', '')
  c.string(raw, 'identity', '')
  c.string(raw, 'page', '', { pattern: RESOURCE_ID, hint: 'page 是 app/pages/ 下的文件名，以小写字母开头，只含小写字母、数字与连字符' })
  c.string(raw, 'aside', '', { pattern: RESOURCE_ID, hint: 'aside 是面板键，以小写字母开头，只含小写字母、数字与连字符' })

  const fields = raw['fields']
  if (fields !== undefined && (!Array.isArray(fields) || fields.length === 0)) {
    c.report('VSA_E_TYPE', 'fields', 'fields 必须是非空数组', '至少声明一个字段')
  } else {
    const seen = new Set<string>()
    checkList(c, fields, 'fields', (item, at) => {
      const id = checkField(c, item, at, 'full')
      if (id !== null) {
        if (seen.has(id)) c.report('VSA_E_DUPLICATE_ID', join(at, 'id'), `字段 id "${id}" 重复`, '同一资源内字段 id 必须唯一')
        seen.add(id)
      }
      return id
    })
  }

  const actionIds = new Set<string>()
  checkList(c, raw['actions'], 'actions', (item, at) => {
    const id = checkAction(c, item, at, 'full')
    if (id !== null) {
      if (actionIds.has(id)) c.report('VSA_E_DUPLICATE_ID', join(at, 'id'), `动作 id "${id}" 重复`, '同一资源内动作 id 必须唯一')
      actionIds.add(id)
    }
    return id
  })

  const menu = raw['menu']
  if (menu !== undefined && !isObject(menu)) {
    c.report('VSA_E_TYPE', 'menu', 'menu 必须是对象', '把 menu 改成 { path, label?, icon?, order?, parent? }')
  } else if (isObject(menu)) {
    c.keys(menu, 'menu', MENU_KEYS, ['path'])
    c.string(menu, 'path', 'menu', { pattern: /^\/[a-z0-9][a-z0-9/_-]*$/, hint: '菜单路径以 / 开头，只含小写字母、数字、/、_、-，且不能只有 /' })
    c.string(menu, 'label', 'menu')
    c.oneOf(menu, 'icon', 'menu', MENU_ICONS)
    c.integer(menu, 'order', 'menu', -1000, 1000)
    c.string(menu, 'parent', 'menu', { pattern: RESOURCE_ID, hint: 'parent 写另一个资源的 id' })
    c.string(menu, 'ability', 'menu', { pattern: ABILITY, hint: '能力键以字母开头，只含字母、数字与 _ . : -，例如 product.view' })
  }
  return c.diagnostics.length === before && checked<ResourceDef>(raw) ? raw : null
}

export function checkView(c: Checker, raw: unknown): ViewDef | null {
  if (!isObject(raw)) {
    c.report('VSA_E_NOT_OBJECT', '', '文件的默认导出不是视图定义', '用 export default defineView({ ... }) 导出视图')
    return null
  }
  const before = c.diagnostics.length
  c.keys(raw, '', VIEW_KEYS, ['id', 'label', 'columns'])
  const id = c.string(raw, 'id', '', { pattern: RESOURCE_ID, hint: '视图 id 以小写字母开头，只含小写字母、数字与连字符' })
  if (id === 'main') c.report('VSA_E_INVALID_VALUE', 'id', '视图 id "main" 保留给默认视图', '换一个 id，例如 stock-check')
  c.string(raw, 'label', '')
  c.integer(raw, 'order', '', -1000, 1000)
  const columns = raw['columns']
  if (columns !== undefined && (!Array.isArray(columns) || columns.length === 0)) {
    c.report('VSA_E_TYPE', 'columns', 'columns 必须是非空数组', '至少写一列，例如 columns: [\'name\']')
  } else {
    const seen = new Set<string>()
    checkList(c, columns, 'columns', (item, at) => {
      let colId: string | null = null
      if (typeof item === 'string') colId = item
      else if (isObject(item)) {
        c.keys(item, at, VIEW_COLUMN_KEYS, ['id'])
        colId = c.string(item, 'id', at)
        c.integer(item, 'width', at, 40, 1200)
        c.oneOf(item, 'align', at, ['left', 'right'] as const)
      } else c.report('VSA_E_TYPE', at, '列必须是字段 id 或 { id, width?, align? }', `把 ${at} 改成字段 id`)
      if (colId !== null) {
        if (seen.has(colId)) c.report('VSA_E_DUPLICATE_ID', at, `列 "${colId}" 重复`, '同一视图中每个字段只出现一次')
        seen.add(colId)
      }
      return colId
    })
  }
  c.ids(raw, 'filters', '')
  c.ids(raw, 'actions', '')
  return c.diagnostics.length === before && checked<ViewDef>(raw) ? raw : null
}

/** 校验项目覆盖文件的结构。字段与动作补丁只校验写出的属性，是否匹配基础定义由 project.ts 判断。 */
export function checkProject(c: Checker, raw: unknown): ProjectDef | null {
  if (!isObject(raw)) {
    c.report('VSA_E_NOT_OBJECT', '', '文件的默认导出不是项目覆盖', '用 export default defineProject({ ... }) 导出项目覆盖')
    return null
  }
  const before = c.diagnostics.length
  for (const key of PROJECT_FORBIDDEN) {
    if (key in raw) c.report('VSA_E_OVERRIDE_FORBIDDEN', key, `项目覆盖不能修改资源的 ${key}`, `${key} 决定数据与路由的身份，只能在基础资源 model.ts 中修改`)
  }
  if (isObject(raw['menu']) && 'path' in raw['menu']) {
    c.report('VSA_E_OVERRIDE_FORBIDDEN', 'menu.path', '项目覆盖不能修改菜单路径', '菜单路径是深链接与权限的依据，只能在基础资源中修改')
  }
  c.keys(
    raw,
    '',
    PROJECT_KEYS,
    [],
  )
  // 禁止项已单独报告，从未知键诊断中去掉重复。
  dedupeForbidden(c, before)
  c.string(raw, 'label', '')
  const menu = c.section(raw, 'menu', '', [...PROJECT_MENU_KEYS, 'path'], false)
  if (menu) {
    c.string(menu, 'label', 'menu')
    c.oneOf(menu, 'icon', 'menu', MENU_ICONS)
    c.integer(menu, 'order', 'menu', -1000, 1000)
    c.string(menu, 'ability', 'menu', { pattern: ABILITY, hint: '能力键以字母开头，只含字母、数字与 _ . : -，例如 product.view' })
  }
  checkList(c, raw['fields'], 'fields', (item, at) => (isObject(item) && typeof item['id'] === 'string' ? item['id'] : (c.report('VSA_E_MISSING_KEY', join(at, 'id'), '字段覆盖缺少 id', '用 id 指明要覆盖或新增的字段'), null)))
  checkList(c, raw['actions'], 'actions', (item, at) => (isObject(item) && typeof item['id'] === 'string' ? item['id'] : (c.report('VSA_E_MISSING_KEY', join(at, 'id'), '动作覆盖缺少 id', '用 id 指明要覆盖或新增的动作'), null)))
  const remove = c.section(raw, 'remove', '', ['fields', 'actions'], false)
  if (remove) {
    c.ids(remove, 'fields', 'remove')
    c.ids(remove, 'actions', 'remove')
  }
  checkList(c, raw['move'], 'move', (item, at) => {
    if (!isObject(item)) {
      c.report('VSA_E_TYPE', at, '移动必须是 { field, after } 或 { field, before }', `把 ${at} 改成 { field: 'stock', after: 'name' }`)
      return null
    }
    c.keys(item, at, ['field', 'after', 'before'], ['field'])
    if ((item['after'] === undefined) === (item['before'] === undefined)) {
      c.report('VSA_E_INVALID_VALUE', at, 'after 与 before 必须且只能写一个', `在 ${at} 中保留 after 或 before 其中之一`)
    }
    c.string(item, 'field', at)
    c.string(item, 'after', at)
    c.string(item, 'before', at)
    return null
  })
  return c.diagnostics.length === before && checked<ProjectDef>(raw) ? raw : null
}

function dedupeForbidden(c: Checker, from: number): void {
  const forbidden = new Set(c.diagnostics.slice(from).filter((d) => d.code === 'VSA_E_OVERRIDE_FORBIDDEN').map((d) => d.path))
  for (let i = c.diagnostics.length - 1; i >= from; i -= 1) {
    const d = c.diagnostics[i]
    if (d && d.code === 'VSA_E_UNKNOWN_KEY' && forbidden.has(d.path)) c.diagnostics.splice(i, 1)
  }
}

/**
 * 校验边界的类型收窄：只能在对应的 check* 函数逐键校验通过之后调用。
 * 这是 unknown 输入进入类型系统的唯一入口，集中在此便于审查。
 */
export function checked<T>(_value: unknown): _value is T {
  return true
}
