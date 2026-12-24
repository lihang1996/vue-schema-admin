const button = (label) => ({ label, eventKey: 'showComponent', eventOption: { comName: 'editForm' } })

module.exports = {
    name: '店铺',
    menu: [
        {
            key: 'product',
            name: '商品管理',
            menuType: 'module',
            moduleType: 'schema',
            schemaConfig: {
                api: '/api/proj/product',
                schema: { type: 'object', properties: { product_name: { type: 'string', label: '商品标题', editFormOption: { comType: 'input' } } } },
                tableConfig: { rowButtons: [button('编辑'), button('下架'), button('删除')] },
                componentConfig: { editForm: { mainKey: 'product_id' } },
            },
        },
        { key: 'order', name: '订单管理', menuType: 'module', moduleType: 'custom', customConfig: { path: '/order' } },
    ],
}
