const assert = require('assert')
const path = require('path')
const loadModel = require('../../model/index.js')

describe('测试模型加载与合并', function(){
    // 这个业务项目特意放在名为 project 的文件夹里
    const [item] = loadModel({ baseDir: path.resolve(__dirname, '../fixtures/project') })

    it('上级文件夹叫 project 时能正确识别模型和项目', ()=>{
        assert.strictEqual(item.model.key, 'shop')
        assert.deepStrictEqual(Object.keys(item.project), ['first'])
        assert.strictEqual(item.project.first.modelKey, 'shop')
    })

    it('菜单按 key 合并：相同覆盖，没有则新增，其余保留', ()=>{
        const { menu } = item.project.first
        assert.deepStrictEqual(menu.map(({ key, name })=>[key, name]), [['product', '商品管理'], ['order', '订单管理'], ['client', '客户管理']])
    })

    it('没有 key 的数组整个替换，不影响通用模型', ()=>{
        const labels = ({ menu })=>menu[0].schemaConfig.tableConfig.rowButtons.map(({ label })=>label)
        assert.deepStrictEqual(labels(item.project.first), ['复制'])
        assert.deepStrictEqual(labels(item.model), ['编辑', '下架', '删除'])
    })
})
