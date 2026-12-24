// 页面接口
module.exports = (app)=>{

    return class ViewController {
        // 返回页面，并把项目信息带给前端
        async renderPage(ctx) {
          const { query, params } = ctx.request
          // 日志工具可能还没加载好
          if (app.logger) {
            app.logger.info(`[ViewController] query: ${JSON.stringify(query)}`)
            app.logger.info(`[ViewController] params: ${JSON.stringify(params)}`)
          }
          await ctx.render(`dist/entry.${ctx.params.page}`, {
            projKey: ctx.query?.proj_key,
            name: app.options?.name,
            theme: app.options?.theme, // 传 'dark' 为深色，默认浅色
            env: app.env?.get(),
            options: JSON.stringify(app.options),
          });
        }
 
    }
}