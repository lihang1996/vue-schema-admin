module.exports = {
    name: '一号店',
    menu: [
        { key: 'product', schemaConfig: { tableConfig: { rowButtons: [{ label: '复制', eventKey: 'showComponent', eventOption: { comName: 'editForm' } }] } } },
        { key: 'client', name: '客户管理', menuType: 'module', moduleType: 'custom', customConfig: { path: '/client' } },
    ],
}
