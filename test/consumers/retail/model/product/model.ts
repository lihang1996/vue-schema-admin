import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'product',
  label: '商品',
  identity: 'id',
  provider: 'product',
  menu: { path: '/products', icon: 'box', order: 10 },
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 110 } },
    { id: 'name', kind: 'text', label: '商品名称', list: { width: 280 } },
    { id: 'category', kind: 'text', label: '分类', emptyText: '未分类', list: { width: 120 } },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2, list: { width: 120 } },
    { id: 'stock', kind: 'integer', label: '库存', list: { width: 100 } },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      list: { width: 110 },
      options: [
        { value: 'active', label: '启用', tone: 'success' },
        { value: 'low', label: '低库存', tone: 'warning' },
        { value: 'out', label: '缺货', tone: 'danger' },
        { value: 'inactive', label: '已停用' },
      ],
    },
    { id: 'updatedAt', kind: 'datetime', label: '更新于', list: { width: 160, align: 'right' } },
  ],
})
