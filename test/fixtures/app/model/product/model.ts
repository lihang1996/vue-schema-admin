export default {
  id: 'product',
  label: '商品',
  identity: 'id',
  provider: 'product',
  menu: { path: '/products', icon: 'box' },
  fields: [
    { id: 'id', kind: 'id', label: '编号' },
    { id: 'name', kind: 'text', label: '名称' },
  ],
}
