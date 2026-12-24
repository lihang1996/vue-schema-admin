// 页面地址
module.exports = (app, router)=>{
    const {view: viewController} = app.controller

    // /view/dashboard 打开 dashboard 页面
    router.get('/view/:page', viewController.renderPage.bind(viewController))
    // 后面还有路径也是同一个页面，由前端路由决定显示什么
    router.get('/view/:page/*', viewController.renderPage.bind(viewController))
}
