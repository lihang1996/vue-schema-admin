import defaults from '../config/config.default'
import { compileModel } from './compile'
import { resolveConfigDiagnostic, type AppConfig } from './config'
import { collectModels } from './entries'
import type { CompiledModel, Diagnostic } from './types'

export type PrepareResult =
  | { readonly ok: true; readonly config: AppConfig; readonly model: CompiledModel }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[]; readonly config: AppConfig }

/**
 * 启动前的同一套检查：合并配置、收集模型、编译。浏览器（createAdminApp）与终端（vsa check）都走这里，
 * 所以两边给出的诊断完全一致。
 *
 * @example
 * const prepared = prepareApp({ config, models: { '/model/product/model.ts': mod }, providerKeys: ['product'] })
 */
export function prepareApp(input: {
  config: unknown
  models: Readonly<Record<string, unknown>>
  providerKeys: readonly string[]
  /** 自定义页面键；不传表示不检查 page 引用。 */
  pageKeys?: readonly string[]
  /** 调用方在收集 provider 时已发现的问题，并入同一份报告。 */
  diagnostics?: readonly Diagnostic[]
  /** 除了配置选用的项目，再把模型中出现的每个项目都编译一遍（vsa check 用），任何一个失败都报告。 */
  allProjects?: boolean
}): PrepareResult {
  const diagnostics: Diagnostic[] = [...(input.diagnostics ?? [])]
  const resolved = resolveConfigDiagnostic(defaults, input.config)
  const config = resolved.ok ? resolved.config : defaults
  if (!resolved.ok) diagnostics.push(resolved.diagnostic)

  const entries = collectModels(input.models)
  if (entries.length === 0) {
    diagnostics.push({
      code: 'VSA_E_MISSING_KEY',
      file: 'model/',
      path: '',
      message: '没有找到任何资源模型',
      hint: '新建 model/<资源>/model.ts 并默认导出 defineResource({ ... })',
      candidates: [],
    })
  }

  const pages = input.pageKeys ? { pageKeys: input.pageKeys } : {}
  const compiled = compileModel(entries, input.providerKeys, { project: resolved.ok ? config.project : null, ...pages })
  if (!compiled.ok) diagnostics.push(...compiled.diagnostics)
  if (compiled.ok && input.allProjects) {
    const seen = new Set(compiled.diagnostics.map(key))
    for (const project of compiled.model.projects) {
      if (project === config.project) continue
      const other = compileModel(entries, input.providerKeys, { project, ...pages })
      if (other.ok) continue
      for (const d of other.diagnostics) {
        if (seen.has(key(d))) continue
        seen.add(key(d))
        diagnostics.push({ ...d, message: `[项目 ${project}] ${d.message}` })
      }
    }
  }
  if (diagnostics.length > 0 || !compiled.ok) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics), config }
  }
  return { ok: true, config, model: compiled.model }
}

function key(d: Diagnostic): string {
  // 不同项目在同一位置产生同码但说明不同的诊断时都要保留，所以把说明也算进键。
  return `${d.code}|${d.file}|${d.path}|${d.message}`
}

function sortDiagnostics(list: Diagnostic[]): Diagnostic[] {
  return [...list].sort((a, b) => a.file.localeCompare(b.file) || a.path.localeCompare(b.path) || a.code.localeCompare(b.code))
}
