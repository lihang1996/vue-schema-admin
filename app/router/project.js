// 项目和模型的接口地址
module.exports = (app,router)=>{
    const { project: projectController } = app.controller
    
    // 单个项目、项目列表、模型列表
    router.get('/api/project', projectController.get.bind(projectController))
    router.get('/api/project/list', projectController.getList.bind(projectController))
    router.get('/api/project/model_list', projectController.getModelList.bind(projectController))
   
} 