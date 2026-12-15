import { defineMiddleware, HttpError } from '@lh199.123/vue-schema-admin/server'

export default defineMiddleware((ctx) => {
  if (ctx.headers.authorization !== ctx.app.config['token']) throw new HttpError(401, 'VSA_E_UNAUTHORIZED', '请先登录')
})
