import type { Diagnostic, DiagnosticCode } from './types'

/** 生成一条诊断，并根据 near 计算最多 3 个相近候选。 */
export function createDiagnostic(input: {
  code: DiagnosticCode
  file: string
  path: string
  message: string
  hint: string
  near?: { value: string; options: readonly string[] }
}): Diagnostic {
  return {
    code: input.code,
    file: input.file,
    path: input.path,
    message: input.message,
    hint: input.hint,
    candidates: input.near ? suggest(input.near.value, input.near.options) : [],
  }
}

/**
 * 把诊断格式化为多行文本，供终端与浏览器控制台使用。
 *
 * @example
 * formatDiagnostic(d)
 * // [VSA_E_UNKNOWN_KEY] model/product/model.ts › fields[2].lsit
 * //   未知键 "lsit"
 * //   你是不是想写：list
 * //   修复：fields[2] 只允许 id、kind、label、emptyText、list、currency、scale
 */
export function formatDiagnostic(d: Diagnostic): string {
  const where = d.path ? `${d.file} › ${d.path}` : d.file
  const lines = [`[${d.code}] ${where}`, `  ${d.message}`]
  if (d.candidates.length > 0) lines.push(`  你是不是想写：${d.candidates.join('、')}`)
  lines.push(`  修复：${d.hint}`)
  return lines.join('\n')
}

/** 按编辑距离挑出相近的候选，用于“你是不是想写”。 */
export function suggest(value: string, options: readonly string[]): string[] {
  const target = value.toLowerCase()
  return options
    .map((option) => ({ option, distance: editDistance(target, option.toLowerCase()) }))
    .filter(({ option, distance }) => distance <= Math.max(2, Math.floor(option.length / 3)))
    .sort((a, b) => a.distance - b.distance || a.option.localeCompare(b.option))
    .slice(0, 3)
    .map(({ option }) => option)
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost)
    }
    previous = current
  }
  return previous[b.length] ?? 0
}
