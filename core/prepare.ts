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
  /** 调用方在收集 provider 时已发现的问题，并入同一份报告。 */
  diagnostics?: readonly Diagnostic[]
}): PrepareResult {
  const diagnostics: Diagnostic[] = [...(input.diagnostics ?? [])]
  const resolved = resolveConfigDiagnostic(defaults, input.config)
  const config = resolved.ok ? resolved.config : defaults
  if (!resolved.ok) diagnostics.push(resolved.diagnostic)

  const collected = collectModels(input.models)
  diagnostics.push(...collected.diagnostics)
  if (collected.entries.length === 0 && collected.diagnostics.length === 0) {
    diagnostics.push({
      code: 'VSA_E_MISSING_KEY',
      file: 'model/',
      path: '',
      message: '没有找到任何资源模型',
      hint: '新建 model/<资源>/model.ts 并默认导出 defineResource({ ... })',
      candidates: [],
    })
  }

  const compiled = compileModel(collected.entries, input.providerKeys)
  if (!compiled.ok) diagnostics.push(...compiled.diagnostics)
  if (diagnostics.length > 0 || !compiled.ok) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics), config }
  }
  return { ok: true, config, model: compiled.model }
}

function sortDiagnostics(list: Diagnostic[]): Diagnostic[] {
  return [...list].sort((a, b) => a.file.localeCompare(b.file) || a.path.localeCompare(b.path) || a.code.localeCompare(b.code))
}
