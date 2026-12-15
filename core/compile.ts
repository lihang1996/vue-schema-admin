import { createDiagnostic } from './diagnostic'
import type {
  CompileResult,
  CompiledColumn,
  CompiledResource,
  Diagnostic,
  DiagnosticCode,
  FieldDef,
  FieldKind,
  MenuIcon,
  ModelEntry,
} from './types'

const FIELD_KINDS: readonly FieldKind[] = ['id', 'text', 'integer', 'money', 'enum', 'boolean', 'datetime']
const MENU_ICONS: readonly MenuIcon[] = ['home', 'box', 'truck', 'users', 'chart', 'list']
const TONES = ['neutral', 'success', 'warning', 'danger'] as const

const RESOURCE_KEYS = ['id', 'label', 'identity', 'fields', 'provider', 'menu'] as const
const MENU_KEYS = ['path', 'label', 'icon', 'order'] as const
const FIELD_BASE_KEYS = ['id', 'kind', 'label', 'emptyText', 'list'] as const
const FIELD_EXTRA_KEYS: Record<FieldKind, readonly string[]> = {
  id: [],
  text: [],
  integer: [],
  money: ['currency', 'scale'],
  enum: ['options'],
  boolean: ['trueText', 'falseText'],
  datetime: [],
}
const FIELD_REQUIRED_EXTRA: Record<FieldKind, readonly string[]> = {
  id: [],
  text: [],
  integer: [],
  money: ['currency', 'scale'],
  enum: ['options'],
  boolean: [],
  datetime: [],
}
const LIST_KEYS = ['width', 'align'] as const
const OPTION_KEYS = ['value', 'label', 'tone'] as const

const RESOURCE_ID = /^[a-z][a-z0-9-]*$/
const FIELD_ID = /^[A-Za-z_][A-Za-z0-9_]*$/
const CURRENCY = /^[A-Z]{3}$/

type Obj = Record<string, unknown>

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function join(path: string, key: string | number): string {
  if (typeof key === 'number') return `${path}[${key}]`
  return path ? `${path}.${key}` : key
}

/** 单个文件的校验上下文：收集诊断，并提供带类型收窄的读取方法。 */
class Checker {
  readonly diagnostics: Diagnostic[] = []

  constructor(readonly file: string) {}

  report(code: DiagnosticCode, path: string, message: string, hint: string, near?: { value: string; options: readonly string[] }): void {
    this.diagnostics.push(createDiagnostic({ code, file: this.file, path, message, hint, ...(near ? { near } : {}) }))
  }

  /** 检查未知键与缺失的必填键。未知键一律报错，不静默忽略。 */
  keys(obj: Obj, path: string, allowed: readonly string[], required: readonly string[]): void {
    const where = path || '资源定义'
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) {
        this.report('VSA_E_UNKNOWN_KEY', join(path, key), `未知键 "${key}"`, `${where} 只允许 ${allowed.join('、')}`, { value: key, options: allowed })
      }
    }
    for (const key of required) {
      if (obj[key] === undefined) {
        this.report('VSA_E_MISSING_KEY', join(path, key), `缺少必填键 "${key}"`, `在 ${where} 中补上 ${key}`)
      }
    }
  }

  string(obj: Obj, key: string, path: string, rule?: { pattern: RegExp; hint: string }): string | null {
    const value = obj[key]
    if (value === undefined) return null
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
    if (value === undefined) return null
    const at = join(path, key)
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      this.report('VSA_E_INVALID_VALUE', at, `${key} 必须是 ${min} 到 ${max} 之间的整数`, `把 ${at} 改成 ${min}–${max} 的整数`)
      return null
    }
    return value
  }

  oneOf<T extends string>(obj: Obj, key: string, path: string, options: readonly T[]): T | null {
    const value = obj[key]
    if (value === undefined) return null
    const at = join(path, key)
    if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) {
      const shown = typeof value === 'string' ? value : JSON.stringify(value)
      this.report('VSA_E_INVALID_VALUE', at, `${key} 不支持取值 "${shown}"`, `${at} 只能是 ${options.join('、')}`, { value: String(value), options })
      return null
    }
    return value as T
  }
}

function checkList(c: Checker, raw: unknown, path: string): void {
  if (raw === undefined) return
  if (!isObject(raw)) {
    c.report('VSA_E_TYPE', path, 'list 必须是对象', `把 ${path} 改成 { width?, align? }`)
    return
  }
  c.keys(raw, path, LIST_KEYS, [])
  c.integer(raw, 'width', path, 40, 1200)
  c.oneOf(raw, 'align', path, ['left', 'right'] as const)
}

function checkOptions(c: Checker, raw: unknown, path: string): void {
  if (!Array.isArray(raw) || raw.length === 0) {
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

function checkField(c: Checker, raw: unknown, path: string): FieldDef | null {
  if (!isObject(raw)) {
    c.report('VSA_E_TYPE', path, '字段必须是对象', `把 ${path} 改成 { id, kind, label }`)
    return null
  }
  const kind = c.oneOf(raw, 'kind', path, FIELD_KINDS)
  if (raw['kind'] === undefined) c.report('VSA_E_MISSING_KEY', join(path, 'kind'), '缺少必填键 "kind"', `kind 只能是 ${FIELD_KINDS.join('、')}`)
  const allowed = [...FIELD_BASE_KEYS, ...(kind ? FIELD_EXTRA_KEYS[kind] : [])]
  c.keys(raw, path, allowed, ['id', 'label', ...(kind ? FIELD_REQUIRED_EXTRA[kind] : [])])
  const id = c.string(raw, 'id', path, { pattern: FIELD_ID, hint: '字段 id 以字母或下划线开头，只含字母、数字、下划线' })
  c.string(raw, 'label', path)
  c.string(raw, 'emptyText', path)
  checkList(c, raw['list'], join(path, 'list'))

  if (kind === 'money') {
    c.string(raw, 'currency', path, { pattern: CURRENCY, hint: '币种使用 3 位大写 ISO 4217 代码，例如 CNY' })
    c.integer(raw, 'scale', path, 0, 6)
  }
  if (kind === 'enum') checkOptions(c, raw['options'], join(path, 'options'))
  if (kind === 'boolean') {
    c.string(raw, 'trueText', path)
    c.string(raw, 'falseText', path)
  }
  if (id === null || kind === null) return null
  // 以上已逐键校验，此处的结构与 FieldDef 一致。
  return raw as unknown as FieldDef
}

function columnOf(field: FieldDef): CompiledColumn {
  const numeric = field.kind === 'integer' || field.kind === 'money'
  return {
    id: field.id,
    label: field.label,
    align: field.list?.align ?? (numeric ? 'right' : 'left'),
    width: field.list?.width ?? null,
    field,
  }
}

function compileEntry(entry: ModelEntry, providerKeys: readonly string[]): { resource: CompiledResource | null; diagnostics: Diagnostic[] } {
  const file = entry.file.replace(/^\.?\//, '')
  const c = new Checker(file)
  const raw = entry.value
  if (!isObject(raw)) {
    c.report('VSA_E_NOT_OBJECT', '', '文件的默认导出不是资源定义', '用 export default defineResource({ ... }) 导出资源')
    return { resource: null, diagnostics: c.diagnostics }
  }

  c.keys(raw, '', RESOURCE_KEYS, RESOURCE_KEYS)
  const id = c.string(raw, 'id', '', { pattern: RESOURCE_ID, hint: '资源 id 以小写字母开头，只含小写字母、数字与连字符' })
  const label = c.string(raw, 'label', '')
  const provider = c.string(raw, 'provider', '')
  const identity = c.string(raw, 'identity', '')

  const fields: FieldDef[] = []
  const rawFields = raw['fields']
  if (rawFields !== undefined && (!Array.isArray(rawFields) || rawFields.length === 0)) {
    c.report('VSA_E_TYPE', 'fields', 'fields 必须是非空数组', '至少声明一个字段')
  } else if (Array.isArray(rawFields)) {
    const seen = new Set<string>()
    rawFields.forEach((rawField, index) => {
      const field = checkField(c, rawField, join('fields', index))
      if (!field) return
      if (seen.has(field.id)) {
        c.report('VSA_E_DUPLICATE_ID', join(join('fields', index), 'id'), `字段 id "${field.id}" 重复`, '同一资源内字段 id 必须唯一')
        return
      }
      seen.add(field.id)
      fields.push(field)
    })
  }

  if (identity !== null && fields.length > 0) {
    const target = fields.find((field) => field.id === identity)
    if (!target) {
      c.report('VSA_E_IDENTITY', 'identity', `identity 指向不存在的字段 "${identity}"`, 'identity 必须是 fields 中某个字段的 id', {
        value: identity,
        options: fields.map((field) => field.id),
      })
    } else if (target.kind !== 'id') {
      c.report('VSA_E_IDENTITY', 'identity', `主键字段 "${identity}" 的 kind 是 ${target.kind}`, `把字段 ${identity} 的 kind 改成 'id'，主键一律按不透明字符串处理`)
    }
  }

  if (provider !== null && !providerKeys.includes(provider)) {
    c.report('VSA_E_PROVIDER_NOT_FOUND', 'provider', `找不到数据提供器 "${provider}"`, `新建 app/api/${provider}.ts，并默认导出包含 list 方法的对象`, {
      value: provider,
      options: providerKeys,
    })
  }

  let menu: CompiledResource['menu'] | null = null
  const rawMenu = raw['menu']
  if (rawMenu !== undefined && !isObject(rawMenu)) {
    c.report('VSA_E_TYPE', 'menu', 'menu 必须是对象', '把 menu 改成 { path, label?, icon?, order? }')
  } else if (isObject(rawMenu)) {
    c.keys(rawMenu, 'menu', MENU_KEYS, ['path'])
    const path = c.string(rawMenu, 'path', 'menu', { pattern: /^\/[a-z0-9][a-z0-9/_-]*$/, hint: '菜单路径以 / 开头，只含小写字母、数字、/、_、-，且不能只有 /' })
    const menuLabel = c.string(rawMenu, 'label', 'menu')
    const icon = c.oneOf(rawMenu, 'icon', 'menu', MENU_ICONS)
    const order = rawMenu['order'] === undefined ? 0 : c.integer(rawMenu, 'order', 'menu', -1000, 1000)
    if (path !== null && order !== null && label !== null) {
      menu = { path, label: menuLabel ?? label, icon: icon ?? 'list', order }
    }
  }

  if (c.diagnostics.length > 0 || id === null || label === null || provider === null || identity === null || menu === null) {
    return { resource: null, diagnostics: c.diagnostics }
  }
  return {
    resource: { id, label, identity, provider, file, menu, columns: fields.map(columnOf) },
    diagnostics: [],
  }
}

/**
 * 校验并编译全部模型文件，生成页面计划。
 *
 * 结果与 entries 的顺序无关：资源按菜单 order、再按 id 排序，诊断按文件与路径排序。
 *
 * @example
 * const result = compileModel([{ file: 'model/product/model.ts', value: product }], ['product'])
 * if (!result.ok) console.error(result.diagnostics.map(formatDiagnostic).join('\n\n'))
 */
export function compileModel(entries: readonly ModelEntry[], providerKeys: readonly string[]): CompileResult {
  const diagnostics: Diagnostic[] = []
  const resources: CompiledResource[] = []
  for (const entry of entries) {
    const result = compileEntry(entry, providerKeys)
    diagnostics.push(...result.diagnostics)
    if (result.resource) resources.push(result.resource)
  }

  const byFile = [...resources].sort((a, b) => a.file.localeCompare(b.file))
  const ids = new Map<string, string>()
  const paths = new Map<string, string>()
  for (const resource of byFile) {
    const firstId = ids.get(resource.id)
    if (firstId) {
      diagnostics.push(createDiagnostic({ code: 'VSA_E_DUPLICATE_ID', file: resource.file, path: 'id', message: `资源 id "${resource.id}" 已在 ${firstId} 中声明`, hint: '资源 id 必须全局唯一' }))
    } else {
      ids.set(resource.id, resource.file)
    }
    const firstPath = paths.get(resource.menu.path)
    if (firstPath) {
      diagnostics.push(createDiagnostic({ code: 'VSA_E_MENU_PATH', file: resource.file, path: 'menu.path', message: `菜单路径 "${resource.menu.path}" 已被 ${firstPath} 使用`, hint: '每个资源的菜单路径必须唯一' }))
    } else {
      paths.set(resource.menu.path, resource.file)
    }
  }

  if (diagnostics.length > 0) {
    diagnostics.sort((a, b) => a.file.localeCompare(b.file) || a.path.localeCompare(b.path) || a.code.localeCompare(b.code))
    return { ok: false, diagnostics }
  }
  resources.sort((a, b) => a.menu.order - b.menu.order || a.id.localeCompare(b.id))
  return { ok: true, model: { resources }, diagnostics: [] }
}
