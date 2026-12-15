/**
 * Node 侧模型加载：按位置约定扫描业务项目的 model/ 与 app/api/，读取配置，调用 core 编译。
 * 供 `vsa check` / `vsa build` 与可选服务端使用；不依赖 Vue、DOM 或 Vite。
 */
import { readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { prepareApp, type PrepareResult } from '../core/prepare'
import { createDiagnostic } from '../core/diagnostic'
import { collectPageKeys, providerKeyOf } from '../core/entries'
import type { Diagnostic } from '../core/types'

/** 加载一个模块并返回其命名空间对象。默认使用 Node 原生 import（需支持 TypeScript 类型剥离的 Node 版本）。 */
export type ModuleImporter = (absoluteFile: string) => Promise<unknown>

export interface LoadModelOptions {
  /** 业务项目根目录。 */
  readonly root: string
  readonly importModule?: ModuleImporter
  /** 把模型中出现的每个项目覆盖都编译检查一遍（vsa check / build 使用）。默认只编译配置选用的项目。 */
  readonly allProjects?: boolean
}

const nativeImport: ModuleImporter = (file) => import(pathToFileURL(file).href)

async function listFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

function relative(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join('/')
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

  const importSafely = async (file: string): Promise<unknown> => {
    try {
      return await load(file)
    } catch (error) {
      diagnostics.push(
        createDiagnostic({
          code: 'VSA_E_NOT_OBJECT',
          file: relative(root, file),
          path: '',
          message: `文件无法加载：${error instanceof Error ? error.message : String(error)}`,
          hint: '先修正该文件的语法或导入路径',
        }),
      )
      return undefined
    }
  }

  const configFile = path.join(root, 'config', 'config.default.ts')
  let config: unknown
  if (existsSync(configFile)) {
    const mod = await importSafely(configFile)
    config = typeof mod === 'object' && mod !== null && 'default' in mod ? (mod as { default: unknown }).default : undefined
  }

  const models: Record<string, unknown> = {}
  for (const file of await listFiles(path.join(root, 'model'))) {
    const mod = await importSafely(file)
    if (mod !== undefined) models[relative(root, file)] = mod
  }

  const providerKeys: string[] = []
  for (const file of await listFiles(path.join(root, 'app', 'api'))) {
    const rel = relative(root, file)
    const key = providerKeyOf(rel)
    if (key !== null) providerKeys.push(key)
    else
      diagnostics.push(
        createDiagnostic({
          code: 'VSA_E_PROVIDER_FILE',
          file: rel,
          path: '',
          message: '无法识别的数据提供器文件位置',
          hint: '数据提供器放在 app/api/<键>.ts，文件名使用小写字母、数字与连字符',
        }),
      )
  }

  // 自定义页面只按文件名收集键，不导入（它们是浏览器组件）。子目录里的组件由页面自己引入，不算页面。
  const pageDir = path.join(root, 'app', 'pages')
  const pageFiles = existsSync(pageDir) ? (await readdir(pageDir, { withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith('.vue')).map((e) => `app/pages/${e.name}`).sort() : []
  const pages = collectPageKeys(pageFiles)
  diagnostics.push(...pages.diagnostics)

  return prepareApp({ config, models, providerKeys, pageKeys: pages.keys, diagnostics, allProjects: options.allProjects ?? false })
}
