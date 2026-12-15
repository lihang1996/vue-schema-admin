/**
 * loader 共用：按目录列出模块文件、文件名转注册键、安全导入并把失败记成诊断。
 */
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createDiagnostic } from '../../core/diagnostic'
import type { Diagnostic, DiagnosticCode } from '../../core/types'

/** 加载一个模块并返回其命名空间对象。默认使用 Node 原生 import（需支持 TypeScript 类型剥离的 Node 版本）。 */
export type ModuleImporter = (absoluteFile: string) => Promise<unknown>

export const nativeImport: ModuleImporter = (file) => import(pathToFileURL(file).href)

const MODULE = /\.(m?ts|m?js)$/
const DECLARATION = /\.d\.m?ts$/
const SEGMENT = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/

export interface LoadContext {
  readonly root: string
  readonly load: ModuleImporter
  readonly diagnostics: Diagnostic[]
}

/** 相对业务根目录、统一为正斜杠的路径，用于诊断。 */
export function relative(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join('/')
}

export function report(ctx: LoadContext, input: { code: DiagnosticCode; file: string; path?: string; message: string; hint: string; near?: { value: string; options: readonly string[] } }): void {
  ctx.diagnostics.push(createDiagnostic({ code: input.code, file: input.file, path: input.path ?? '', message: input.message, hint: input.hint, ...(input.near ? { near: input.near } : {}) }))
}

/** 递归列出目录下的模块文件（.ts、.mts、.js、.mjs，不含声明文件），按路径排序。目录不存在时返回空。 */
export async function listModules(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((e) => e.isFile() && MODULE.test(e.name) && !DECLARATION.test(e.name))
    .map((e) => path.join(e.parentPath, e.name))
    .sort()
}

/** user-role → userRole */
export function camel(segment: string): string {
  return segment.replace(/[-_]([a-z0-9])/g, (_, c: string) => c.toUpperCase())
}

/**
 * 文件在目录下的注册路径：admin/user-role.ts → ['admin', 'userRole']。
 * 名称不合规时记诊断并返回 null。
 */
export function registryPath(ctx: LoadContext, dir: string, file: string): string[] | null {
  const parts = path.relative(dir, file).split(path.sep)
  const last = parts.length - 1
  parts[last] = (parts[last] ?? '').replace(MODULE, '')
  const bad = parts.find((p) => !SEGMENT.test(p))
  if (bad !== undefined) {
    report(ctx, { code: 'VSA_E_SERVER_FILE', file: relative(ctx.root, file), message: `文件或目录名 "${bad}" 无法作为注册键`, hint: '使用小写字母开头，只含小写字母、数字、连字符或下划线，例如 user-role.ts' })
    return null
  }
  return parts.map(camel)
}

/** 导入模块并取默认导出；失败时记诊断。 */
export async function importDefault(ctx: LoadContext, file: string): Promise<{ ok: true; value: unknown } | { ok: false }> {
  let mod: unknown
  try {
    mod = await ctx.load(file)
  } catch (error) {
    report(ctx, { code: 'VSA_E_SERVER_FILE', file: relative(ctx.root, file), message: `文件无法加载：${error instanceof Error ? error.message : String(error)}`, hint: '先修正该文件的语法或导入路径' })
    return { ok: false }
  }
  if (typeof mod !== 'object' || mod === null || !('default' in mod) || (mod as { default: unknown }).default === undefined) {
    report(ctx, { code: 'VSA_E_SERVER_FILE', file: relative(ctx.root, file), path: 'default', message: '文件没有默认导出', hint: '用 export default 导出该文件登记的内容' })
    return { ok: false }
  }
  return { ok: true, value: (mod as { default: unknown }).default }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** 按路径读取嵌套注册表中的叶子。 */
export function lookup(tree: Readonly<Record<string, unknown>>, keys: readonly string[]): unknown {
  let node: unknown = tree
  for (const key of keys) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, key)) return undefined
    node = (node as Record<string, unknown>)[key]
  }
  return node
}

/** 注册表中全部叶子的点分路径（用于“你是不是想写”）。 */
export function leafNames(entries: ReadonlyMap<string, unknown>): string[] {
  return [...entries.keys()].sort()
}
