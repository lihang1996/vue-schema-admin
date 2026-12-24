// 故意写错：product 没有写 moduleType 对应的地址
module.exports = {
    name: '店铺',
    menu: [
        { key: 'product', name: '商品管理', menuType: 'module', moduleType: 'custom' },
        { key: 'order', name: '订单管理', menuType: 'module', moduleType: 'schema', schemaConfig: require('./schemas/order') },
    ],
}
