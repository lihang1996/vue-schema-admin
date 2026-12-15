import { defineView } from '@lh199.123/vue-schema-admin'

export default defineView({
  id: 'stock-check',
  label: '库存巡检',
  columns: ['name', { id: 'stock', width: 140 }, 'status'],
})
