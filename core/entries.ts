import { createDiagnostic } from './diagnostic'
import type { Diagnostic, ModelEntry } from './types'

/** 资源模型文件的位置约定：model/<资源目录>/model.ts。 */
const MODEL_FILE = /^model\/[a-z][a-z0-9-]*\/model\.ts$/
/** 数据提供器文件的位置约定：app/api/<键>.ts，文件名即 provider 键。 */
const PROVIDER_FILE = /^app\/api\/([a-z][a-z0-9-]*)\.ts$/

/** 把 import.meta.glob 的键（/model/x/model.ts）或相对路径统一为 model/x/model.ts。 */
export function normalizeFile(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.?\//, '')
}

function defaultExport(mod: unknown): unknown {
  if (typeof mod === 'object' && mod !== null && 'default' in mod) return (mod as { default: unknown }).default
  return undefined
}

/**
 * 从模块表（import.meta.glob 的结果，或 Node 侧逐个 import 的结果）中取出待编译的模型。
 * 不符合位置约定的文件产生诊断，而不是被静默跳过。
 *
 * @example
 * collectModels({ '/model/product/model.ts': { default: product } })
 * // { entries: [{ file: 'model/product/model.ts', value: product }], diagnostics: [] }
 */
export function collectModels(modules: Readonly<Record<string, unknown>>): { entries: ModelEntry[]; diagnostics: Diagnostic[] } {
  const entries: ModelEntry[] = []
  const diagnostics: Diagnostic[] = []
  for (const [key, mod] of Object.entries(modules)) {
    const file = normalizeFile(key)
    if (!MODEL_FILE.test(file)) {
      diagnostics.push(
        createDiagnostic({
          code: 'VSA_E_MODEL_FILE',
          file,
          path: '',
          message: '无法识别的模型文件位置',
          hint: '资源模型放在 model/<资源目录>/model.ts，目录名使用小写字母、数字与连字符',
        }),
      )
      continue
    }
    entries.push({ file, value: defaultExport(mod) })
  }
  return { entries, diagnostics }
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
      diagnostics.push(
        createDiagnostic({
          code: 'VSA_E_PROVIDER_FILE',
          file,
          path: '',
          message: '无法识别的数据提供器文件位置',
          hint: '数据提供器放在 app/api/<键>.ts，文件名使用小写字母、数字与连字符',
        }),
      )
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
