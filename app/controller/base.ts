import type { ServerConfig } from '../../server/loader/config'
import type { ServerApp, ServiceMap } from '../../server/types'

/**
 * 控制器基类。方法接收请求上下文，返回值作为 JSON 响应；返回 undefined 时响应 204。
 *
 * @example
 * // app/controller/product.ts
 * export default class ProductController extends Controller {
 *   async list(ctx: RequestContext) { return this.service.product.list(ctx.query, ctx.signal) }
 * }
 */
export class Controller {
  readonly app: ServerApp
  readonly config: ServerConfig

  constructor(app: ServerApp) {
    this.app = app
    this.config = app.config
  }

  get service(): ServiceMap {
    return this.app.service
  }
}
