/**
 * 服务端公开类型。业务可以用声明合并为 service 补上具体类型：
 *
 * @example
 * declare module '@lh199.123/vue-schema-admin/server' {
 *   interface ServiceMap { product: ProductService }
 * }
 */
import type { CompiledModel } from '../core/types'
import type { ServerConfig } from './loader/config'

/** app.service 的类型。默认是空接口，业务通过声明合并补充。 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- 供业务声明合并
export interface ServiceMap {}

/** 装配完成后的服务端实例：配置、服务、控制器与扩展。 */
export interface ServerApp {
  /** 业务项目根目录（绝对路径）。 */
  readonly root: string
  /** 选用的环境名；未指定时为 null。 */
  readonly env: string | null
  readonly config: ServerConfig
  /** 每个配置叶子键由哪个文件决定，排查“这个值从哪来”时用。 */
  readonly configSources: Readonly<Record<string, string>>
  readonly service: ServiceMap
  readonly controller: Readonly<Record<string, unknown>>
  readonly middlewares: Readonly<Record<string, unknown>>
  readonly routerSchema: Readonly<Record<string, unknown>>
  /** model/ 存在时为编译后的页面模型，否则为 null。 */
  readonly model: CompiledModel | null
  /** app/extend/ 登记的扩展。 */
  readonly [extend: string]: unknown
}

/** 一次请求的上下文：中间件与控制器方法共用同一个对象。 */
export interface RequestContext<Body = unknown> {
  readonly app: ServerApp
  /** 请求标识：合法的 x-request-id 请求头原样沿用，否则由框架生成；响应头与错误体都带上它。 */
  readonly requestId: string
  readonly method: string
  readonly url: string
  readonly params: Readonly<Record<string, string>>
  readonly query: Readonly<Record<string, unknown>>
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  /** 已按 schema 校验的请求体。中间件在解析请求体之前运行，此时为 undefined。 */
  readonly body: Body
  /** 客户端断开或服务关闭时触发；把它传给数据库与下游请求。 */
  readonly signal: AbortSignal
  /** 中间件与控制器之间传递数据，例如认证后的用户。 */
  readonly state: Record<string, unknown>
  /** 设置响应状态码（默认 200；返回 undefined 时默认 204）。 */
  status(code: number): void
  /** 请求结束（正常完成或客户端断开）后按登记的逆序执行，用于释放连接、事务等资源。 */
  onCleanup(fn: () => void | Promise<void>): void
}

/** 中间件：在解析请求体与校验之前运行，抛出 HttpError 即结束请求（例如 401）。 */
export type Middleware = (ctx: RequestContext<undefined>) => void | Promise<void>

/** 扩展：启动时调用一次，返回值登记为 app.<名称>；带 close() 的值在服务关闭时按逆序释放。 */
export type Extend<T = unknown> = (app: ServerApp) => T | Promise<T>

/** 请求各部分的 JSON Schema，与 Fastify 的 schema 选项一致；query 是 querystring 的别名。 */
export interface RouteSchema {
  readonly params?: object
  readonly querystring?: object
  readonly query?: object
  readonly headers?: object
  readonly body?: object
  readonly response?: object
}

export interface RouteDef {
  /** 控制器方法，例如 'product.list' 指向 app/controller/product.ts 的 list 方法。 */
  readonly handler: string
  /** 内联规则，或 app/router-schema/ 中某个文件的注册键。写接口（POST、PUT、PATCH）必须声明 body。 */
  readonly schema?: RouteSchema | string
  /** 只对该路由生效的中间件（app/middleware/ 的注册键），在全局中间件之后运行。 */
  readonly middleware?: readonly string[]
}

/** app/router/*.ts 的默认导出：'METHOD /path' → 路由声明。 */
export type Routes = Readonly<Record<string, RouteDef>>
