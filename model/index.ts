/**
 * Node 侧的模块加载与模型编译：扫描 model/、app/api/、app/pages/，读取配置，调用 core 编译。
 * 供 `vsa check` / `vsa build`（经 Vite 的模块执行器加载）与可选服务端（默认 Node 原生加载）使用；
 * 不依赖 Vue、DOM 或 Vite。
 */
import { readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { collectPageKeys, defaultExport, providerFileDiagnostic, providerKeyOf } from '../core/entries'
import { createDiagnostic } from '../core/diagnostic'
import { prepareApp, type PrepareResult } from '../core/prepare'
import type { Diagnostic } from '../core/types'

/** 加载一个模块并返回其命名空间对象。默认使用 nativeImport（需要 Node 能直接加载 .ts）。 */
export type ModuleImporter = (absoluteFile: string) => Promise<unknown>

/**
 * 当前运行时能否直接加载 .ts：Node 的原生类型剥离在 22.18、23.6 与 24 起默认开启
 * （`process.features.typescript` 为 'strip' 或 'transform'），Node 20 与 22.18 之前不支持。
 */
export function canImportTypeScript(features: unknown): boolean {
  return typeof features === 'string' && features !== ''
}

/** 当前 Node 不能直接加载 .ts。信息指向 Node 版本与 importModule，不指向某个业务文件。 */
export class TypeScriptLoadError extends Error {
  override readonly name = 'TypeScriptLoadError'
  constructor() {
    super(
      `当前 Node（${process.version}）不能直接加载 TypeScript 文件。默认加载器用 Node 原生方式加载 .ts，需要 Node 22.18 及以上（22.x）或 24 及以上；` +
        '也可以给 createAdminServer 或 loadModel 传入 importModule，改用 tsx、jiti 等加载器',
    )
  }
}

/**
 * 默认加载器：Node 原生 import。业务模块写成可擦除的 TypeScript 语法，相对导入要写扩展名。
 * .ts 文件在不支持类型剥离的 Node 上直接给出可定位的说明，而不是 Node 自带的 Unknown file extension。
 * supported 只是为了能在测试里模拟旧版 Node，生产环境用 process.features.typescript 判断。
 */
export function createNativeImporter(supported: () => boolean = () => canImportTypeScript(process.features?.typescript)): ModuleImporter {
  return async (file) => {
    if (/\.m?ts$/.test(file) && !supported()) throw new TypeScriptLoadError()
    return import(pathToFileURL(file).href)
  }
}

export const nativeImport: ModuleImporter = createNativeImporter()

/** 相对业务根目录、统一为正斜杠的路径，用于诊断。 */
export function relative(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join('/')
}

export interface ModuleFailure {
  readonly file: string
  readonly message: string
  readonly hint: string
}

/** 加载失败时诊断用的三要素。Node 版本问题的修复提示与语法、导入路径问题不同。 */
export function moduleFailure(root: string, file: string, error: unknown): ModuleFailure {
  const version = error instanceof TypeScriptLoadError
  return {
    file: relative(root, file),
    message: `文件无法加载：${error instanceof Error ? error.message : String(error)}`,
    hint: version ? '换用 Node 22.18 及以上或 24 及以上，或传入 importModule 改用 tsx、jiti 等加载器' : '先修正该文件的语法或导入路径（相对导入要写扩展名）',
  }
}

/**
 * 加载一个模块；失败时不抛出，返回诊断用的信息，由调用方按自己的错误码登记。
 * @example
 * const loaded = await importSafely(root, file, load)
 * if (loaded.ok) use(loaded.value) else report(ctx, { code: 'VSA_E_SERVER_FILE', ...loaded.failure })
 */
export async function importSafely(root: string, file: string, load: ModuleImporter): Promise<{ ok: true; value: unknown } | { ok: false; failure: ModuleFailure }> {
  try {
    return { ok: true, value: await load(file) }
  } catch (error) {
    return { ok: false, failure: moduleFailure(root, file, error) }
  }
}

async function listFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

/**
 * 读取并编译业务项目的配置与模型。provider 只按文件名收集键，不导入（它们是浏览器代码）。
 *
 * @example
 * const result = await loadModel({ root: process.cwd() })
 * if (!result.ok) console.error(result.diagnostics.map(formatDiagnostic).join('\n\n'))
 */
export async function loadModel(options: LoadModelOptions): Promise<PrepareResult> {
  const root = path.resolve(options.root)
  const load = options.importModule ?? nativeImport
  const diagnostics: Diagnostic[] = []

  const importSafelyAs = async (file: string): Promise<unknown> => {
    const loaded = await importSafely(root, file, load)
    if (loaded.ok) return loaded.value
    diagnostics.push(createDiagnostic({ code: 'VSA_E_NOT_OBJECT', path: '', ...loaded.failure }))
    return undefined
  }

  const configFile = path.join(root, 'config', 'config.default.ts')
  let config: unknown
  if (existsSync(configFile)) config = defaultExport(await importSafelyAs(configFile))

  const models: Record<string, unknown> = {}
  for (const file of await listFiles(path.join(root, 'model'))) {
    const mod = await importSafelyAs(file)
    if (mod !== undefined) models[relative(root, file)] = mod
  }

  const providerKeys: string[] = []
  for (const file of await listFiles(path.join(root, 'app', 'api'))) {
    const key = providerKeyOf(relative(root, file))
    if (key !== null) providerKeys.push(key)
    else diagnostics.push(providerFileDiagnostic(relative(root, file)))
  }

  // 自定义页面只按文件名收集键，不导入（它们是浏览器组件）。子目录里的组件由页面自己引入，不算页面。
  const pageDir = path.join(root, 'app', 'pages')
  const pageFiles = existsSync(pageDir) ? (await readdir(pageDir, { withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith('.vue')).map((e) => `app/pages/${e.name}`).sort() : []
  const pages = collectPageKeys(pageFiles)
  diagnostics.push(...pages.diagnostics)

  return prepareApp({ config, models, providerKeys, pageKeys: pages.keys, diagnostics, allProjects: options.allProjects ?? false })
}

export interface LoadModelOptions {
  /** 业务项目根目录。 */
  readonly root: string
  /** 加载模块的方式；默认 Node 原生 import（见 nativeImport）。 */
  readonly importModule?: ModuleImporter
  /** 把模型中出现的每个项目覆盖都编译检查一遍（vsa check / build 使用）。默认只编译配置选用的项目。 */
  readonly allProjects?: boolean
}
