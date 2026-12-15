import { createAdminApp } from '@lh199.123/vue-schema-admin/pages'
import '@lh199.123/vue-schema-admin/style.css'
import config from '../config/config.default'

createAdminApp({
  config,
  models: import.meta.glob('/model/**/*.ts', { eager: true }),
  providers: import.meta.glob('/app/api/*.ts', { eager: true }),
}).mount('#app')
