// 统一处理报错：后面任何一步出错都会到这里

module.exports = (app)=>{
   return async (ctx, next)=>{
    try {
        await next()
        
    } catch (err) {
        // 记日志
        const { status, message, detail} = err
 
           // 日志工具可能还没加载好
           if (app.logger) {
            app.logger.info(JSON.stringify(err))
            app.logger.error('[-- exception --]:', err)
            app.logger.error('[-- exception --]:', status, message, detail)
        } else {
            console.error('[-- exception --]:', err)
            console.error('[-- exception --]:', status, message, detail)
        }

        if(message && message.indexOf('template not found') > -1 ){
            // 页面不存在，跳回首页
            ctx.status = 302
            ctx.redirect(`${app.options?.homePage}`)
            return
        }

        // 接口报错，返回统一的提示
        const resBody = {
            succes: false,
            code:50000, 
            message: '网络异常 请稍后重试'
        }
        ctx.status = 200
        ctx.body = resBody
    }
   }
}