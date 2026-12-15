export default {
  id: 'product',
  label: '商品',
  identity: 'id',
  provider: 'product',
  menu: { path: '/products' },
  fields: [
    { id: 'id', kind: 'id', label: '编号' },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2 },
  ],
}
