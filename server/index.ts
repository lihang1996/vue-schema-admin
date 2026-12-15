/**
 * ./server 入口：Node 侧能力。不依赖 Vue、DOM、Vite；纯服务端项目只需 Node 与宿主传入的 Fastify。
 *
 * createAdminServer 按固定顺序执行七类 loader：
 *   config → middleware → extend → service → controller → router-schema → router
 * 任何一步失败都会带着来源路径报告，并释放已经创建的资源（Fastify 实例、扩展）。
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { formatDiagnostic } from '../core/diagnostic'
import type { CompiledModel, Diagnostic } from '../core/types'
import { loadModel } from '../model/index'
import { asFastify, fastifyOptions, wire, type FastifyFactory, type FastifyLike } from './adapter/fastify'
import { loadConfig } from './loader/config'
import { nativeImport, type LoadContext, type ModuleImporter } from './loader/files'
import { instantiateAll, loadExtends, loadInstances, loadMiddleware, loadRouterSchemas, type Closer } from './loader/registry'
import { loadRoutes } from './loader/router'
import type { Extend, Middleware, RouteSchema, Routes, ServerApp } from './types'

export interface AdminServerOptions {
  /** 业务项目根目录。默认 process.cwd()。 */
  readonly root?: string
  /** 宿主的 Fastify 工厂：import Fastify from 'fastify'。框架只调用它，不自带 Fastify。 */
  readonly fastify: FastifyFactory
  /** 环境名，读取 config/config.<env>.ts；不传只用 config.default.ts。找不到对应文件时失败并列出可用环境。 */
  readonly env?: string | null
  /** 显式运行参数，最后合并，优先级最高。例如 { server: { port: 0 } }。 */
  readonly config?: Readonly<Record<string, unknown>>
  /** 加载业务模块的方式。默认 Node 原生 import（.ts 需 Node 的类型剥离；相对导入要写扩展名）。 */
  readonly importModule?: ModuleImporter
}

export interface AdminServer {
  readonly app: ServerApp
  /** 底层 Fastify 实例（宿主可以注册自己的插件或用 inject 做测试）。 */
  readonly fastify: unknown
  /** 已注册的路由，便于启动日志与测试。 */
  readonly routes: readonly { readonly method: string; readonly url: string; readonly handler: string; readonly file: string }[]
  /** 开始监听。默认使用 config.server 的 host 与 port；返回实际地址。 */
  listen(options?: { port?: number; host?: string }): Promise<string>
  /** 停止接收新请求、取消在途请求，再按逆序释放扩展。可重复调用。 */
  close(): Promise<void>
}

/** 装配失败：diagnostics 给出每个问题的文件、路径与修复建议。 */
export class ServerLoadError extends Error {
  readonly diagnostics: readonly Diagnostic[]
  constructor(diagnostics: readonly Diagnostic[]) {
    super(`服务端装配失败（${String(diagnostics.length)} 个问题）：\n\n${diagnostics.map(formatDiagnostic).join('\n\n')}`)
    this.name = 'ServerLoadError'
    this.diagnostics = diagnostics
  }
}

const RESERVED = ['root', 'env', 'config', 'configSources', 'service', 'controller', 'middlewares', 'routerSchema', 'model']

async function release(fastify: FastifyLike | null, closers: Closer[]): Promise<unknown[]> {
  const errors: unknown[] = []
  if (fastify) {
    try {
      await fastify.close()
    } catch (error) {
      errors.push(error)
    }
  }
  for (const closer of closers.splice(0).reverse()) {
    try {
      await closer.close()
    } catch (error) {
      errors.push(new Error(`释放扩展 ${closer.name} 失败：${error instanceof Error ? error.message : String(error)}`, { cause: error }))
    }
  }
  return errors
}

/**
 * 装配业务目录并返回可监听的服务。不会自己监听端口，调用 listen() 才开始。
 *
 * @example
 * import Fastify from 'fastify'
 * import { createAdminServer } from '@lh199.123/vue-schema-admin/server'
 *
 * const server = await createAdminServer({ fastify: Fastify, env: process.env.VSA_ENV })
 * await server.listen()
 * process.once('SIGTERM', () => void server.close())
 */
export async function createAdminServer(options: AdminServerOptions): Promise<AdminServer> {
  if (typeof options.fastify !== 'function') throw new TypeError("createAdminServer 需要 fastify 工厂：import Fastify from 'fastify'，再传 { fastify: Fastify }")
  const root = path.resolve(options.root ?? process.cwd())
  if (!existsSync(root)) throw new Error(`业务根目录不存在：${root}`)
  const ctx: LoadContext = { root, load: options.importModule ?? nativeImport, diagnostics: [] }
  const closers: Closer[] = []
  let fastify: FastifyLike | null = null
  const shutdown = new AbortController()

  const fail = async (): Promise<never> => {
    const errors = await release(fastify, closers)
    throw new ServerLoadError(ctx.diagnostics.concat(errors.map((e) => ({ code: 'VSA_E_SERVER_FILE', file: '', path: '', message: String(e), hint: '释放资源失败', candidates: [] }))))
  }

  try {
    // 1 config
    const env = options.env ?? null
    const loaded = await loadConfig(ctx, { env, overrides: options.config })
    if (!loaded) return await fail()

    // 模型（存在 model/ 时）：服务端拒绝启动错误的页面定义。
    let model: CompiledModel | null = null
    if (existsSync(path.join(root, 'model'))) {
      const result = await loadModel({ root, importModule: ctx.load })
      if (!result.ok) {
        ctx.diagnostics.push(...result.diagnostics)
        return await fail()
      }
      model = result.model
    }

    const app: Record<string, unknown> = { root, env, config: loaded.config, configSources: loaded.sources, model }
    const server = app as unknown as ServerApp
    fastify = asFastify(options.fastify(fastifyOptions(loaded.config.server)))

    // 2 middleware
    const middleware = await loadMiddleware(ctx)
    app['middlewares'] = middleware.tree
    if (ctx.diagnostics.length) return await fail()

    // 3 extend（拒绝覆盖；带 close 的值登记为待释放）
    await loadExtends(ctx, app, RESERVED, closers)
    if (ctx.diagnostics.length) return await fail()

    // 4 service、5 controller：先登记全部名称，再逐个构造。
    const services = await loadInstances(ctx, server, 'app/service', '服务')
    app['service'] = services.tree
    const controllers = await loadInstances(ctx, server, 'app/controller', '控制器')
    app['controller'] = controllers.tree
    if (ctx.diagnostics.length) return await fail()
    instantiateAll(ctx, services.tree, services.entries, '服务')
    instantiateAll(ctx, controllers.tree, controllers.entries, '控制器')
    if (ctx.diagnostics.length) return await fail()

    // 6 router-schema
    const schemas = await loadRouterSchemas(ctx)
    app['routerSchema'] = Object.fromEntries([...schemas].map(([name, entry]) => [name, entry.value]))
    if (ctx.diagnostics.length) return await fail()

    // 7 router
    const routes = await loadRoutes(ctx, { controllers: controllers.tree, controllerEntries: controllers.entries, schemas, middleware: middleware.byName })
    if (ctx.diagnostics.length) return await fail()

    Object.freeze(app)
    wire(fastify, server, middleware.global, routes, shutdown.signal)
    try {
      await fastify.ready()
    } catch (error) {
      ctx.diagnostics.push({ code: 'VSA_E_ROUTE_INVALID', file: 'app/router/', path: '', message: `Fastify 拒绝了路由或规则：${error instanceof Error ? error.message : String(error)}`, hint: '检查 schema 是否是合法的 JSON Schema', candidates: [] })
      return await fail()
    }

    const instance = fastify
    let closing: Promise<void> | null = null
    return {
      app: server,
      fastify: instance,
      routes: routes.map((r) => ({ method: r.method, url: r.url, handler: r.handlerName, file: r.file })),
      listen: (opts = {}) => instance.listen({ port: opts.port ?? loaded.config.server.port, host: opts.host ?? loaded.config.server.host }),
      close: () =>
        (closing ??= (async () => {
          shutdown.abort()
          const errors = await release(instance, closers)
          if (errors.length) throw new AggregateError(errors, '关闭服务时部分资源释放失败')
        })()),
    }
  } catch (error) {
    if (error instanceof ServerLoadError) throw error
    await release(fastify, closers)
    throw error
  }
}

/** 中间件类型助手。 */
export function defineMiddleware(fn: Middleware): Middleware {
  return fn
}

/** 扩展类型助手。 */
export function defineExtend<T>(fn: Extend<T>): Extend<T> {
  return fn
}

/** 路由文件类型助手。 */
export function defineRoutes<const R extends Routes>(routes: R): R {
  return routes
}

/** 规则文件类型助手。 */
export function defineRouteSchema<const S extends RouteSchema>(schema: S): S {
  return schema
}

export { Controller } from '../app/controller/base'
export { Service } from '../app/service/base'
export { HttpError } from './http-error'
export type { FieldIssue } from './http-error'
export type { FastifyFactory, FastifyOptions } from './adapter/fastify'
export type { ServerConfig, ServerSettings } from './loader/config'
export type { ModuleImporter } from './loader/files'
export type { Extend, Middleware, RequestContext, RouteDef, RouteSchema, Routes, ServerApp, ServiceMap } from './types'

export { loadModel } from '../model/index'
export type { LoadModelOptions } from '../model/index'
export { formatDiagnostic } from '../core/diagnostic'
export type { PrepareResult } from '../core/prepare'
export type { AppConfig } from '../core/config'
export type { CompiledModel, CompiledResource, Diagnostic } from '../core/types'
