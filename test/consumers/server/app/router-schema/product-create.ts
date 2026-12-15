import { defineRouteSchema } from '@lh199.123/vue-schema-admin/server'

export default defineRouteSchema({
  body: { type: 'object', required: ['price'], properties: { price: { type: 'integer', minimum: 0 } } },
})
