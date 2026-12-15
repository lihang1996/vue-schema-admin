import type { ServerConfig } from '../../server/loader/config'
import type { ServerApp, ServiceMap } from '../../server/types'

/**
 * 服务基类。loader 先装配配置，再登记服务，因此构造时 app.config 与 app.service 都已可用。
 *
 * @example
 * // app/service/product.ts
 * export default class ProductService extends Service {
 *   async list() { return this.app.db.query('select * from product') }
 * }
 */
export class Service {
  readonly app: ServerApp
  readonly config: ServerConfig

  constructor(app: ServerApp) {
    this.app = app
    this.config = app.config
  }

  /** 其他服务（按需构造，与文件顺序无关）。 */
  get service(): ServiceMap {
    return this.app.service
  }
}
