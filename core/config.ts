import { createDiagnostic, suggest } from './diagnostic'
import type { Diagnostic } from './types'

/** 应用配置：框架默认值（config/config.default.ts）与业务 config/config.default.ts 合并后的结果。 */
export interface AppConfig {
  readonly title: string
  /** 部署路径，以 / 开头并以 / 结尾，例如 /admin/。 */
  readonly base: string
  readonly homePath: string | null
  readonly pageSize: 20 | 50 | 100
  readonly locale: string
  readonly timeZone: string
  /** 选用的项目覆盖（model/<资源>/project/<项目>.ts 的文件名）；null 表示只用基础定义。 */
  readonly project: string | null
  /** 实例请求客户端的基址，provider 里 request({ url: 'products' }) 相对它拼接。空字符串表示当前域的根路径。 */
  readonly apiBase: string
  /** 请求超时（毫秒）。 */
  readonly requestTimeout: number
  /** 主题：auto 跟随系统；light / dark 固定。只作用于实例根节点，不改宿主页面。 */
  readonly theme: 'auto' | 'light' | 'dark'
}

export type UserConfig = Partial<AppConfig>

const KEYS: readonly (keyof AppConfig)[] = ['title', 'base', 'homePath', 'pageSize', 'locale', 'timeZone', 'project', 'apiBase', 'requestTimeout', 'theme']

/** 配置写错时抛出；message 指明键名与修复方式。 */
export class ConfigError extends Error {
  override readonly name = 'ConfigError'
}

/**
 * 声明业务配置，只做类型收窄。
 *
 * @example
 * // config/config.default.ts
 * export default defineConfig({ title: '零售后台', base: '/admin/' })
 */
export function defineConfig(config: UserConfig): UserConfig {
  return Object.freeze({ ...config })
}

/**
 * 把业务配置合并到框架默认值上并校验。未知键与非法值直接抛错，不静默忽略。
 *
 * @example
 * resolveConfig(defaults, { title: '零售后台' }).title // '零售后台'
 * resolveConfig(defaults, { pagesize: 50 }) // 抛出 ConfigError：未知配置键 "pagesize"，你是不是想写 pageSize
 */
export function resolveConfig(defaults: AppConfig, user: unknown): AppConfig {
  if (user === undefined || user === null) return defaults
  if (typeof user !== 'object' || Array.isArray(user)) {
    throw new ConfigError('config/config.default.ts 的默认导出必须是对象，请使用 export default defineConfig({ ... })')
  }
  const input = user as Record<string, unknown>
  for (const key of Object.keys(input)) {
    if (!(KEYS as readonly string[]).includes(key)) {
      // 与模型诊断同一套“你是不是想写”：拼写相近的键也给出候选。
      const near = [...suggest(key, [...KEYS]), ...KEYS.filter((known) => known.toLowerCase() === key.toLowerCase())][0]
      throw new ConfigError(`未知配置键 "${key}"${near ? `，你是不是想写 ${near}` : ''}。可用的键：${KEYS.join('、')}`)
    }
  }
  const merged = { ...defaults, ...input } as Record<keyof AppConfig, unknown>

  const text = (key: keyof AppConfig): string => {
    const value = merged[key]
    if (typeof value !== 'string' || value.trim() === '') throw new ConfigError(`配置 ${key} 必须是非空字符串`)
    return value
  }
  const base = text('base')
  if (!/^\/([^/]+\/)*$/.test(base)) throw new ConfigError(`配置 base 必须以 / 开头并以 / 结尾，例如 /admin/，当前为 "${base}"`)
  const homePath = merged.homePath
  if (homePath !== null && (typeof homePath !== 'string' || !homePath.startsWith('/'))) {
    throw new ConfigError('配置 homePath 必须是以 / 开头的路径，或 null')
  }
  const project = merged.project
  if (project !== null && (typeof project !== 'string' || !/^[a-z][a-z0-9-]*$/.test(project))) {
    throw new ConfigError('配置 project 必须是项目名（小写字母开头，只含小写字母、数字与连字符），或 null')
  }
  const apiBase = merged.apiBase
  if (typeof apiBase !== 'string') throw new ConfigError('配置 apiBase 必须是字符串，例如 /api/ 或 https://api.example.com/v1/')
  const requestTimeout = merged.requestTimeout
  if (typeof requestTimeout !== 'number' || !Number.isInteger(requestTimeout) || requestTimeout < 1000 || requestTimeout > 600_000) {
    throw new ConfigError('配置 requestTimeout 必须是 1000 到 600000 之间的整数（毫秒）')
  }
  const theme = merged.theme
  if (theme !== 'auto' && theme !== 'light' && theme !== 'dark') throw new ConfigError('配置 theme 只能是 auto、light 或 dark')
  const pageSize = merged.pageSize
  if (pageSize !== 20 && pageSize !== 50 && pageSize !== 100) throw new ConfigError('配置 pageSize 只能是 20、50 或 100')

  return {
    title: text('title'),
    base,
    homePath,
    pageSize,
    locale: text('locale'),
    timeZone: text('timeZone'),
    project,
    apiBase,
    requestTimeout,
    theme,
  }
}

/**
 * resolveConfig 的诊断版：配置错误转成与模型错误同格式的诊断，供页面与 vsa check 统一展示。
 */
export function resolveConfigDiagnostic(
  defaults: AppConfig,
  user: unknown,
  file = 'config/config.default.ts',
): { ok: true; config: AppConfig } | { ok: false; diagnostic: Diagnostic } {
  try {
    return { ok: true, config: resolveConfig(defaults, user) }
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return {
      ok: false,
      diagnostic: createDiagnostic({ code: 'VSA_E_CONFIG', file, path: '', message: error.message, hint: '按说明修改该键，或删除它以使用框架默认值' }),
    }
  }
}
