const koaRouter = require('koa-router')
const glob = require('glob')
const path = require('path')
const {sep} = path

// 加载 app/router 下的所有路由
module.exports = (app)=>{
   // 创建路由对象
   const router = new koaRouter()

   // 框架自带的路由
   const elpisRouterPath = path.resolve(__dirname, `..${sep}..${sep}app${sep}router`)
   // 逐个注册
   const elpisFileList = glob.sync(path.resolve(elpisRouterPath, `.${sep}**${sep}**.js`))
   elpisFileList.forEach(file => {
   require(path.resolve(file))(app,router)
   })


   // 业务项目的路由
   const businessRouterPath = path.resolve(app.businessPath, `.${sep}router`)
   // 逐个注册
   const businessFileList = glob.sync(path.resolve(businessRouterPath, `.${sep}**${sep}**.js`))
   businessFileList.forEach(file => {
    require(path.resolve(file))(app,router)
   })

   // 都没匹配上，跳回首页
   router.get('*', async (ctx, next) => {
    ctx.status = 302
    ctx.redirect(`${app?.options?.homePage ?? '/'}`)
   })
   
   // 让路由生效
   app.use(router.routes())
   app.use( router.allowedMethods() )
}