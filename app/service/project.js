// 项目和模型的数据，来自 model 目录
module.exports = (app)=>{
    const BaseService = require('./base')(app)
    const modelList = require('../../model/index.js')(app)

    
   
    return class ProjectService extends BaseService {
        // 按 key 找一个项目
        get(projKey) {
            let projConfg 
            modelList.forEach(modelItem=>{
                if(modelItem.project[projKey]){
                    projConfg = modelItem.project[projKey]
                }
            })
            return projConfg
        }
        // 取和 projKey 同一个模型的所有项目，没传就取全部
         getList = ({projKey})=>{
           return modelList.reduce((preList,modelItem)=>{
            const {project} = modelItem
            if (!project) {
                return preList
            }

            // 这个模型里没有 projKey，跳过
            if(projKey && !project[projKey]){ return preList}
           
            for(const pKey in project){
                preList.push(project[pKey])
            }
            return preList
           },[])
        }

        // 取所有模型和项目
        async getModelList(){
            return modelList
        }
    }
} 