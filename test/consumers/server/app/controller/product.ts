import { Controller, type RequestContext } from '@lh199.123/vue-schema-admin/server'
import type ProductService from '../service/product.ts'

export default class ProductController extends Controller {
  private get products(): ProductService {
    return (this.service as { product: ProductService }).product
  }

  list() {
    const rows = this.products.list()
    return { rows, total: rows.length }
  }

  create(ctx: RequestContext<{ price: number }>) {
    ctx.status(201)
    return this.products.create(ctx.body)
  }
}
