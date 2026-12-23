import { createDiagnostic } from './diagnostic'
import type { Diagnostic, ModelEntry } from './types'

/** 数据提供器文件的位置约定：app/api/<键>.ts，文件名即 provider 键。 */
const PROVIDER_FILE = /^app\/api\/([a-z][a-z0-9-]*)\.ts$/

/** 自定义页面的位置约定：app/pages/<键>.vue，文件名即模型中 page 的值。 */
const PAGE_FILE = /^app\/pages\/([a-z][a-z0-9-]*)\.vue$/

/** 把 import.meta.glob 的键（/model/x/model.ts）或相对路径统一为 model/x/model.ts。 */
function normalizeFile(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.?\//, '')
}

/** 模块的默认导出；不是带 default 的对象时为 undefined。 */
export function defaultExport(mod: unknown): unknown {
  if (typeof mod === 'object' && mod !== null && 'default' in mod) return (mod as { default: unknown }).default
  return undefined
}

/**
 * 从模块表（import.meta.glob 的结果，或 Node 侧逐个 import 的结果）中取出待编译的模型。
 * 文件位置约定（资源、视图、项目覆盖）由 compileModel 检查，不符合的文件产生诊断而不是被静默跳过。
 *
 * @example
 * collectModels({ '/model/product/model.ts': { default: product } })
 * // [{ file: 'model/product/model.ts', value: product }]
 */
export function collectModels(modules: Readonly<Record<string, unknown>>): ModelEntry[] {
  return Object.entries(modules).map(([key, mod]) => ({ file: normalizeFile(key), value: defaultExport(mod) }))
}

/** 数据提供器文件不在约定位置时的诊断。浏览器（import.meta.glob）与 Node（扫描目录）两侧共用。 */
export function providerFileDiagnostic(file: string): Diagnostic {
  return createDiagnostic({
    code: 'VSA_E_PROVIDER_FILE',
    file,
    path: '',
    message: '无法识别的数据提供器文件位置',
    hint: '数据提供器放在 app/api/<键>.ts，文件名使用小写字母、数字与连字符',
  })
}

/** 从文件路径得到 provider 键；不符合约定时返回 null。 */
export function providerKeyOf(file: string): string | null {
  return PROVIDER_FILE.exec(normalizeFile(file))?.[1] ?? null
}

/**
 * 校验数据提供器模块：默认导出必须是带 list 方法的对象。
 * 返回合法的 provider 表与诊断；provider 的具体类型由页面层断言。
 */
export function collectProviders(modules: Readonly<Record<string, unknown>>): { providers: Map<string, object>; diagnostics: Diagnostic[] } {
  const providers = new Map<string, object>()
  const diagnostics: Diagnostic[] = []
  for (const [key, mod] of Object.entries(modules)) {
    const file = normalizeFile(key)
    const providerKey = providerKeyOf(file)
    if (providerKey === null) {
      diagnostics.push(providerFileDiagnostic(file))
      continue
    }
    const value = defaultExport(mod)
    if (typeof value !== 'object' || value === null || typeof (value as { list?: unknown }).list !== 'function') {
      diagnostics.push(
        createDiagnostic({
          code: 'VSA_E_PROVIDER_INVALID',
          file,
          path: 'list',
          message: '默认导出缺少 list 方法',
          hint: 'export default { async list(query, ctx) { return { rows, total } } }',
        }),
      )
      continue
    }
    providers.set(providerKey, value)
  }
  return { providers, diagnostics }
}

/** 从文件路径得到自定义页面键；不符合约定时返回 null。 */
function pageKeyOf(file: string): string | null {
  return PAGE_FILE.exec(normalizeFile(file))?.[1] ?? null
}

function pageFileDiagnostic(file: string): Diagnostic {
  return createDiagnostic({
    code: 'VSA_E_PAGE_FILE',
    file,
    path: '',
    message: '无法识别的自定义页面文件位置',
    hint: '自定义页面放在 app/pages/<键>.vue，文件名使用小写字母、数字与连字符；子目录中的组件由页面自己引入',
  })
}

/**
 * 收集自定义页面：import.meta.glob('/app/pages/*.vue', { eager: true }) 的结果。
 * 返回页面键 → 组件（默认导出）与诊断；组件的具体类型由页面层断言。
 */
export function collectPages(modules: Readonly<Record<string, unknown>>): { pages: Map<string, unknown>; diagnostics: Diagnostic[] } {
  const pages = new Map<string, unknown>()
  const diagnostics: Diagnostic[] = []
  for (const [key, mod] of Object.entries(modules)) {
    const file = normalizeFile(key)
    const pageKey = pageKeyOf(file)
    const value = defaultExport(mod)
    if (pageKey === null) diagnostics.push(pageFileDiagnostic(file))
    else if (value === undefined || value === null) diagnostics.push(createDiagnostic({ code: 'VSA_E_PAGE_FILE', file, path: 'default', message: '文件没有默认导出组件', hint: '单文件组件 .vue 会自动默认导出；用 import.meta.glob 时加 { eager: true }' }))
    else pages.set(pageKey, value)
  }
  return { pages, diagnostics }
}

/** Node 侧按文件名收集页面键（不导入 .vue 文件）。 */
export function collectPageKeys(files: readonly string[]): { keys: string[]; diagnostics: Diagnostic[] } {
  const keys: string[] = []
  const diagnostics: Diagnostic[] = []
  for (const file of files) {
    const key = pageKeyOf(file)
    if (key === null) diagnostics.push(pageFileDiagnostic(normalizeFile(file)))
    else keys.push(key)
  }
  return { keys, diagnostics }
}
