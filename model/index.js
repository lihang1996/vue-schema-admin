const _ = require('lodash')
const glob = require('glob')
const path = require('path')
const {sep} = path
const validate = require('./validate')

// 每一项都有 key 的数组才能逐项合并，例如 menu
const hasKey = (list) => list.every(item => item?.key !== undefined)

// 项目继承模型：同名的用项目的，没写的用模型的
const projectExtendModel = (model, project)=>{
    return _.mergeWith({}, model, project,(modelValue,projValue)=>{
        // 数组要按 key 逐项合并
        if(Array.isArray(modelValue) && Array.isArray(projValue)){
            // 按钮、选项、必填字段这类没有 key 的数组分不出谁对应谁，直接用 project 的
            if(!hasKey(modelValue) || !hasKey(projValue)){
                return projValue
            }

            let result = []
          
            // 两边都有 => 用项目的覆盖
            // 只有项目有 => 新增
            // 只有模型有 => 保留
            

            // 覆盖和保留
            for(let i = 0; i < modelValue.length; ++i){
                let modelItem = modelValue[i]
                const projItem = projValue.find(projItem=>projItem.key === modelItem.key);
                // 两边都有，继续往里一层合并
                result.push(projItem ? projectExtendModel(modelItem, projItem) : modelItem)
            }

            // 新增
            for(let i = 0; i < projValue.length; ++i){
                const  projItem = projValue[i]
                const modelItem = modelValue.find(modelItem=>modelItem.key === projItem.key)
                if(!modelItem){
                    result.push(projItem)
                }
            }
            return result
        }
    })
}
/**
 * 读取 model 目录，返回合并好的结果
 * [{ model: 模型, project: { 项目key: 项目 } }]
 */

module.exports = (app)=>{
    const modelList = []

    // 找出 model 目录下的所有 js
    const modelPath = path.resolve(app.baseDir, `.${sep}model`)
    const fileList = glob.sync(path.resolve(modelPath, `.${sep}**${sep}**.js`))
    fileList.forEach(file=>{
        // 只看 model 目录以内的路径，上级文件夹叫 project 或 model 时不受影响
        const relativePath = path.relative(modelPath, file).split(sep).join('/')
        if(relativePath.indexOf('index.js') > -1){return}

        const isProjectFile = relativePath.indexOf('/project/') > -1
        const isModelFile = relativePath.endsWith('/model.js')
        // 仅加载 model.js 与 project/*.js，跳过 schemas 等辅助目录
        if (!isProjectFile && !isModelFile) {
            return
        }

        // 是项目还是模型
        const type = isProjectFile ? 'project' : 'model'
        if(type === 'project'){
            const modelKey = relativePath.match(/^(.*?)\/project\//)?.[1]

            const projKey = relativePath.match(/\/project\/(.*?)\.js$/)?.[1]

            let modelItem = modelList.find(item=>item.model?.key === modelKey)
            if(!modelItem){ // 第一次遇到这个模型，先建一条
                modelItem = {}
                modelList.push(modelItem)
            }
            if(!modelItem.project){
                modelItem.project = {} // 放它的各个项目
            }
            modelItem.project[projKey] = require(path.resolve(file))
            modelItem.project[projKey].key = projKey // 文件名就是项目的 key
            modelItem.project[projKey].modelKey = modelKey // 属于哪个模型
        }
        if(type === 'model'){
            const modelKey = relativePath.match(/^(.*?)\/model\.js$/)?.[1]
            let modelItem = modelList.find(item=>item.model?.key === modelKey)
            if(!modelItem){
                modelItem = {}
                modelList.push(modelItem)
            }
            modelItem.model = require(path.resolve(file))
            modelItem.model.key = modelKey // 目录名就是模型的 key
        }
    })
    // 每个项目都和自己的模型合并
    modelList.forEach(item=>{
        const { model, project } = item
        if (!model || !project) {
            return
        }
        for(const key in project){
            project[key] = projectExtendModel(model, project[key])
        }
    })
    // 配置写错时直接停在启动这一步，并说明错在哪里
    validate(modelList, modelPath)
    return modelList
   
}