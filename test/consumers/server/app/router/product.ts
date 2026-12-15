import { defineRoutes } from '@lh199.123/vue-schema-admin/server'

export default defineRoutes({
  'GET /api/v1/products': { handler: 'product.list' },
  'POST /api/v1/products': { handler: 'product.create', schema: 'productCreate' },
})
