import { defineResource } from '@lh199.123/vue-schema-admin'

/** 自定义页面示例：菜单与权限照常由模型声明，页面本身是 app/pages/stock-alert.vue。 */
export default defineResource({
  id: 'stock-alert',
  label: '库存预警',
  identity: 'id',
  provider: 'product',
  page: 'stock-alert',
  menu: { path: '/stock-alerts', icon: 'chart', order: 15, ability: 'product.view' },
  fields: [
    { id: 'id', kind: 'id', label: '编号' },
    { id: 'name', kind: 'text', label: '商品名称' },
    { id: 'stock', kind: 'integer', label: '库存' },
  ],
})
