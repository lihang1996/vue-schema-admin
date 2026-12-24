const assert = require('assert')
const path = require('path')
const loadModel = require('../../model/index.js')
const validate = require('../../model/validate.js')

const getError = (fn)=>{
    try {
        fn()
    } catch (e) {
        return e.message
    }
    return ''
}

describe('测试模型配置校验', function(){
    it('报出错误所在的文件，几个项目共有的错误只报一次', ()=>{
        const message = getError(()=>loadModel({ baseDir: path.resolve(__dirname, '../fixtures/invalid') }))
        const files = message.split('\n\n').slice(1).map(item=>item.trim().split('\n').map(line=>line.trim()))
        assert.deepStrictEqual(files.map(([file, ...errors])=>[file.split(path.sep).join('/'), errors]), [
            ['model/shop/model.js', ['菜单 product 缺少 customConfig.path']],
            ['model/shop/schemas/order.js', ['菜单 order 的字段 status：不认识 searchOptoin，是不是想写 searchOption？']],
            ['model/shop/project/second.js', ['菜单 client 不认识 menutType，是不是想写 menuType？']],
        ])
    })

    // 从一份正确的配置开始，每次改错一处
    const check = (change = ()=>{})=>{
        const button = { label: '编辑', eventKey: 'showComponent', eventOption: { comName: 'editForm' }, visibleWhen: { field: 'status', value: 'on' } }
        const schemaConfig = {
            api: '/api/proj/product',
            schema: {
                type: 'object',
                properties: {
                    status: { type: 'string', label: '状态', searchOption: { comType: 'select', enumList: [] }, tableOption: { comType: 'tag', enumList: [], width: 90 }, editFormOption: { comType: 'select', enumList: [] } },
                    price: { type: 'number', label: '售价', minimum: 0, icon: '自己加的键', searchOption: { comType: 'input', visibleWhen: { field: 'status', value: 'on' } }, editFormOption: { comType: 'inputNumber', visibleWhen: { field: 'status', value: 'on' } } },
                },
                required: ['price'],
            },
            tableConfig: { rowButtons: [button, { label: '删除', eventKey: 'remove', eventOption: { params: { id: 'schema::id' } } }] },
            componentConfig: { editForm: { mainKey: 'id' } },
        }
        const menu = [
            { key: 'product', name: '商品', moduleType: 'schema', schemaConfig },
            { key: 'setting', name: '设置', menuType: 'group', subMenu: [{ key: 'rules', name: '规范', moduleType: 'iframe', iframeConfig: { path: '/rules.html' } }] },
        ]
        change({ menu, schemaConfig, button, ...schemaConfig.schema.properties })
        return getError(()=>validate([{ project: { first: { key: 'first', modelKey: 'shop', name: '一号店', menu } } }], '/app/model'))
    }

    it('正确的配置和业务自己加的键不报错', ()=>{
        assert.strictEqual(check(), '')
    })

    const cases = [
        ['菜单 key 重复', ({ menu })=>{ menu[1].subMenu[0].key = 'product' }, '菜单 product 的 key 重复了'],
        ['moduleType 写错', ({ menu })=>{ menu[0].moduleType = 'schemas' }, '菜单 product moduleType 不能是 schemas，可以写 schema、custom、iframe、sider'],
        ['缺少 menuType 和 moduleType', ({ menu })=>{ delete menu[0].moduleType }, '菜单 product 缺少 menuType'],
        ['分组没有子菜单', ({ menu })=>{ delete menu[1].subMenu }, '菜单 setting 的 subMenu 缺少菜单数组'],
        ['字段缺少 label', ({ price })=>{ delete price.label }, '字段 price：缺少 label'],
        ['用了没声明的弹窗配置', ({ price })=>{ price.createFormOption = {} }, 'componentConfig 里没有 createForm，createFormOption 不会生效'],
        ['列表的 comType 写错', ({ status })=>{ status.tableOption.comType = 'tga' }, 'tableOption 的 comType 不能是 tga，可以写 tag、amount'],
        ['select 没有选项', ({ status })=>{ delete status.searchOption.enumList }, 'searchOption 用了 select，缺少 enumList'],
        ['搜索条件依赖的字段不存在', ({ price })=>{ price.searchOption.visibleWhen.field = 'type' }, 'searchOption 的 visibleWhen 用到了 type，但 type 没有写 searchOption'],
        ['表单字段依赖的字段不在同一个表单里', ({ status })=>{ delete status.editFormOption }, 'editFormOption 的 visibleWhen 用到了 status，但 status 没有写 editFormOption'],
        ['表单字段的 operator 写错', ({ price })=>{ price.editFormOption.visibleWhen.operator = '=' }, 'editFormOption 的 visibleWhen 的 operator 不能是 ='],
        ['required 里有不存在的字段', ({ schemaConfig })=>{ schemaConfig.schema.required = ['prices'] }, 'required 里有不存在的字段 prices'],
        ['按钮的 eventKey 写错', ({ button })=>{ button.eventKey = 'show' }, 'rowButtons 第 1 个按钮：eventKey 不能是 show'],
        ['按钮打开的弹窗没有声明', ({ button })=>{ button.eventOption.comName = 'detailPanel' }, 'componentConfig 里没有 detailPanel，现有 editForm'],
        ['按钮的 operator 写错', ({ button })=>{ button.visibleWhen.operator = '>' }, 'visibleWhen 的 operator 不能是 >'],
        ['schemaConfig 是空的', ({ menu })=>{ menu[0].schemaConfig = {} }, '缺少 schema.properties'],
    ]
    cases.forEach(([name, change, expected])=>{
        it(name, ()=>{
            const message = check(change)
            assert(message.includes(expected), message || '没有报错')
        })
    })
})
