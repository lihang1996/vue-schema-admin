import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'product',
  label: '商品',
  identity: 'id',
  provider: 'product',
  menu: { path: '/products', icon: 'box', order: 10, ability: 'product.view' },
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 110 } },
    { id: 'name', kind: 'text', label: '商品名称', list: { width: 260 }, filter: { op: 'contains' }, form: { required: true, span: 24, help: '最多 60 个字' }, rules: { maxLength: 60 } },
    { id: 'category', kind: 'text', label: '分类', emptyText: '未分类', list: { width: 120 } },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2, list: { width: 120, sortable: true }, filter: { op: 'between' }, form: { required: true, group: '价格与库存' }, rules: { min: 0 } },
    { id: 'stock', kind: 'integer', label: '库存', default: 0, list: { width: 100, sortable: true }, form: { group: '价格与库存' }, rules: { min: 0 } },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      default: 'active',
      list: { width: 110 },
      filter: { op: 'in' },
      options: [
        { value: 'active', label: '启用', tone: 'success' },
        { value: 'low', label: '低库存', tone: 'warning' },
        { value: 'out', label: '缺货', tone: 'danger' },
        { value: 'inactive', label: '已停用' },
      ],
    },
    { id: 'featured', kind: 'boolean', label: '首页推荐', trueText: '推荐', falseText: '不推荐', default: false, list: false, filter: { op: 'eq' } },
    { id: 'updatedAt', kind: 'datetime', label: '更新于', list: { width: 160, align: 'right', sortable: true }, filter: { op: 'between' }, form: false },
  ],
  actions: [
    { id: 'deactivate', label: '停用', scope: 'batch', ability: 'product.edit', confirm: '停用后商品不再在门店售卖，可以随时重新启用。' },
    { id: 'remove', label: '删除', scope: 'row', ability: 'product.remove', danger: true, confirm: '删除后不能恢复。' },
  ],
})
