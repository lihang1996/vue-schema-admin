// 框架的全局中间件，请求按下面的顺序经过
const path = require('path');
module.exports = (app) => {
    // 静态文件
    const koaStatic = require('koa-static')
    app.use(koaStatic(path.resolve(process.cwd(), './app/public')))
    // 业务项目里没有的文件，用框架自带的（页面模板引用的 normalize.css 和 logo.png）
    app.use(koaStatic(path.resolve(__dirname, './public')))
    // 页面模板
    const koaNunjucks = require('koa-nunjucks-2');
    app.use(koaNunjucks({
        ext: 'tpl',
        path: path.resolve(process.cwd(), './app/public'),
        nunjucksConfig: {
            noCache: true,
            trimBlocks: true
        }
    }));

    // 解析请求体，之后才能用 ctx.request.body
    const bodyParser = require('koa-bodyparser');
    app.use(bodyParser({
        formList: '1000mb',
        enableTypes: ['json', 'form', 'text']
    }));

    // 统一处理报错
    app.use(app.middlewares.errorHandler);

    // // 签名校验，业务项目需要时自己打开
    // app.use(app.middlewares.apiSignVerify);

    // // 参数校验，业务项目需要时自己打开
    // app.use(app.middlewares.apiParamsVerify);

    // 取出当前项目，放到 ctx.projKey
    app.use(app.middlewares.projectHandler);
}