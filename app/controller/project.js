// 项目和模型的接口
module.exports = (app)=>{
    const BaseController = require('./base')(app)

    return class ProjectController extends BaseController {

        // 取一个项目的完整配置，页面靠它生成菜单
        get(ctx){
            const { proj_key: projKey} = ctx.request.query

            const { project: projectService} = app.service
            const projConfg =  projectService.get(projKey)

            if(!projConfg){
                this.fail(ctx, '获取项目异常', 50000)
                return
            }

            this.success(ctx, projConfg)
        }
        // 取同一个模型下的项目列表，没传 proj_key 就取全部
         getList(ctx){
            const { proj_key: projKey} = ctx.request.query

            const { project: projectService} = app.service
            const projectList =  projectService.getList({projKey})

            // 只返回列表要用的字段
            const dtoProjectList = projectList.map(item=>{
                const {modelKey, key,name, desc, homePage} = item
                return {modelKey,key, name, desc, homePage}
            })

            this.success(ctx, dtoProjectList)
        }


        // 取所有模型和它们的项目
        async getModelList(ctx){
            const { project: projectService} = app.service
            const modelList = await projectService.getModelList()
            // 只返回列表要用的字段
            const dtoModelList = modelList.reduce((preList,item)=>{
                const { model, project} = item
                // 模型
                const { key, name, desc} = model
                const dtoModel = { key ,name, desc}

                // 模型下的项目
                const dtoProject  = Object.keys(project).reduce((preObj, projKey)=>{
                    const {key, name, desc, homePage} = project[projKey]
                    preObj[projKey] = {key, name, desc, homePage}
                    return preObj
                },{})
                preList.push({
                    model: dtoModel,
                    project: dtoProject
                })
                return preList
            },[])

            this.success(ctx, dtoModelList)
        }
    } 
}