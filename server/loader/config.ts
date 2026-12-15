/**
 * 第 1 类 loader：配置。框架默认 → 业务 config.default.ts → 业务 config.<env>.ts → 显式参数，深合并并逐项记录来源。
 *
 * config.default.ts 会被浏览器入口一并打包，所以只能写前端也认识的键；服务端专用的键（server、数据库地址等）
 * 写在 config.<env>.ts 或显式参数里，它们只在 Node 侧读取。
 */
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import defaults from '../../config/config.default'
import { resolveConfigDiagnostic, type AppConfig } from '../../core/config'
import { importDefault, isPlainObject, report, type LoadContext } from './files'

export interface ServerSettings {
  /** listen() 默认使用的地址。默认 127.0.0.1，只在本机可达。 */
  readonly host: string
  /** listen() 默认使用的端口。默认 7001；传 0 由系统分配。 */
  readonly port: number
  /** 请求体上限（字节）。默认 1 MiB。 */
  readonly bodyLimit: number
  /** 是否打开 Fastify 的日志。默认关闭。 */
  readonly logger: boolean
}

/** 服务端看到的配置：前端配置 + server 设置 + 业务自己的键。 */
export type ServerConfig = AppConfig & { readonly server: ServerSettings } & { readonly [key: string]: unknown }

export const SERVER_DEFAULTS: ServerSettings = { host: '127.0.0.1', port: 7001, bodyLimit: 1024 * 1024, logger: false }

const FRAMEWORK = 'vue-schema-admin/config/config.default.ts'
const FRONT_KEYS = new Set(Object.keys(defaults))
const ENV_FILE = /^config\.([a-z][a-z0-9-]*)\.(m?ts|m?js)$/

export interface ConfigResult {
  readonly config: ServerConfig
  /** 每个叶子键（点分路径）最后由哪个文件或来源决定。 */
  readonly sources: Readonly<Record<string, string>>
}

/** 深合并：普通对象逐键合并，其余（数组、基本值）整体替换。 */
function merge(target: Record<string, unknown>, source: Record<string, unknown>, origin: string, prefix: string, sources: Record<string, string>): void {
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue
    const at = prefix ? `${prefix}.${key}` : key
    const current = target[key]
    if (isPlainObject(value) && isPlainObject(current)) {
      const copy = { ...current }
      merge(copy, value, origin, at, sources)
      target[key] = copy
    } else if (isPlainObject(value)) {
      const copy: Record<string, unknown> = {}
      merge(copy, value, origin, at, sources)
      target[key] = copy
    } else {
      for (const known of Object.keys(sources)) if (known.startsWith(`${at}.`)) Reflect.deleteProperty(sources, known)
      target[key] = value
      sources[at] = origin
    }
  }
}

async function envFiles(dir: string): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!existsSync(dir)) return out
  for (const name of (await readdir(dir)).sort()) {
    const env = ENV_FILE.exec(name)?.[1]
    if (env !== undefined && env !== 'default' && !out.has(env)) out.set(env, path.join(dir, name))
  }
  return out
}

async function defaultFile(dir: string): Promise<string | null> {
  for (const ext of ['ts', 'mts', 'js', 'mjs']) {
    const file = path.join(dir, `config.default.${ext}`)
    if (existsSync(file)) return file
  }
  return null
}

function checkServer(ctx: LoadContext, value: unknown, origin: (key: string) => string): ServerSettings {
  if (!isPlainObject(value)) {
    report(ctx, { code: 'VSA_E_TYPE', file: origin('server'), path: 'server', message: 'server 必须是对象', hint: "server: { host: '127.0.0.1', port: 7001 }" })
    return SERVER_DEFAULTS
  }
  const known = Object.keys(SERVER_DEFAULTS)
  for (const key of Object.keys(value)) {
    if (!known.includes(key)) report(ctx, { code: 'VSA_E_UNKNOWN_KEY', file: origin(`server.${key}`), path: `server.${key}`, message: `未知的 server 键 "${key}"`, hint: `server 只允许 ${known.join('、')}`, near: { value: key, options: known } })
  }
  const { host, port, bodyLimit, logger } = value
  if (typeof host !== 'string' || host === '') report(ctx, { code: 'VSA_E_TYPE', file: origin('server.host'), path: 'server.host', message: 'server.host 必须是非空字符串', hint: "例如 '127.0.0.1' 或 '0.0.0.0'" })
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 0 || port > 65535) report(ctx, { code: 'VSA_E_TYPE', file: origin('server.port'), path: 'server.port', message: 'server.port 必须是 0–65535 的整数', hint: '传 0 由系统分配空闲端口' })
  if (typeof bodyLimit !== 'number' || !Number.isInteger(bodyLimit) || bodyLimit <= 0) report(ctx, { code: 'VSA_E_TYPE', file: origin('server.bodyLimit'), path: 'server.bodyLimit', message: 'server.bodyLimit 必须是正整数（字节）', hint: '例如 1048576 表示 1 MiB' })
  if (typeof logger !== 'boolean') report(ctx, { code: 'VSA_E_TYPE', file: origin('server.logger'), path: 'server.logger', message: 'server.logger 必须是布尔值', hint: 'true 打开 Fastify 日志' })
  return value as unknown as ServerSettings
}

/**
 * @example
 * const { config, sources } = await loadConfig(ctx, { env: 'prod', overrides: { server: { port: 0 } } })
 * sources['server.port'] // '显式参数'
 */
export async function loadConfig(ctx: LoadContext, options: { env: string | null; overrides: unknown }): Promise<ConfigResult | null> {
  const before = ctx.diagnostics.length
  const dir = path.join(ctx.root, 'config')
  const sources: Record<string, string> = {}
  const merged: Record<string, unknown> = {}
  merge(merged, { ...defaults, server: SERVER_DEFAULTS }, FRAMEWORK, '', sources)

  const layers: { origin: string; value: unknown }[] = []
  const base = await defaultFile(dir)
  if (base) {
    const loaded = await importDefault(ctx, base)
    if (loaded.ok) {
      const origin = path.relative(ctx.root, base).split(path.sep).join('/')
      // 浏览器也会读这个文件，所以这里与前端同一套严格校验：只能写前端认识的键。
      const front = resolveConfigDiagnostic(defaults, loaded.value)
      if (!front.ok) ctx.diagnostics.push({ ...front.diagnostic, file: origin })
      else layers.push({ origin, value: loaded.value })
    }
  }

  const envs = await envFiles(dir)
  if (options.env !== null) {
    const file = envs.get(options.env)
    if (!file) {
      const available = [...envs.keys()]
      report(ctx, {
        code: 'VSA_E_ENV_NOT_FOUND',
        file: `config/config.${options.env}.ts`,
        message: `找不到环境 "${options.env}" 的配置文件`,
        hint: available.length ? `可用的环境：${available.join('、')}` : `新建 config/config.${options.env}.ts，或不传 env 只用 config.default.ts`,
        near: { value: options.env, options: available },
      })
    } else {
      const loaded = await importDefault(ctx, file)
      const origin = path.relative(ctx.root, file).split(path.sep).join('/')
      if (loaded.ok && !isPlainObject(loaded.value)) report(ctx, { code: 'VSA_E_NOT_OBJECT', file: origin, message: '环境配置的默认导出必须是对象', hint: 'export default { server: { port: 8080 } }' })
      else if (loaded.ok) layers.push({ origin, value: loaded.value })
    }
  }

  if (options.overrides !== undefined) {
    if (!isPlainObject(options.overrides)) report(ctx, { code: 'VSA_E_NOT_OBJECT', file: '显式参数', message: 'createAdminServer 的 config 必须是对象', hint: 'createAdminServer({ config: { server: { port: 0 } } })' })
    else layers.push({ origin: '显式参数', value: options.overrides })
  }

  for (const layer of layers) merge(merged, layer.value as Record<string, unknown>, layer.origin, '', sources)
  if (ctx.diagnostics.length > before) return null

  const origin = (key: string): string => sources[key] ?? Object.entries(sources).find(([k]) => k.startsWith(`${key}.`))?.[1] ?? FRAMEWORK
  // 合并后再按前端规则校验一次前端键：环境文件与显式参数也不能把它们改成非法值。
  const front = resolveConfigDiagnostic(defaults, Object.fromEntries(Object.entries(merged).filter(([k]) => FRONT_KEYS.has(k))))
  if (!front.ok) ctx.diagnostics.push({ ...front.diagnostic, file: layers.at(-1)?.origin ?? 'config/config.default.ts' })
  const server = checkServer(ctx, merged['server'], origin)
  if (ctx.diagnostics.length > before) return null
  return { config: { ...merged, ...(front.ok ? front.config : defaults), server } as ServerConfig, sources }
}
