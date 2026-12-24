// 框架内核：创建 Koa 服务，并按顺序加载各个目录
const Koa = require('koa');
const path = require('path');
const { sep } = path; // 兼容不同操作系统上的斜杠

// 引入判断环境的模块
const env = require('./env')

const middlewareLoader = require('./loader/middleware');
const routerSchemaLoader = require('./loader/router-schema');
const routerLoader = require('./loader/router');
const controllerLoader = require('./loader/controller');
const serviceLoader = require('./loader/service');
const configLoader = require('./loader/config');
const extendLoader = require('./loader/extend');


module.exports = {
    /**
       * 启动项目
       * @param options 项目配置
       * options = {
       *    name // 项目名称，显示在浏览器标题和页面左上角
       *    homePage // 项目首页，访问未知地址时跳到这里
       *    theme // 传 'dark' 为深色，默认浅色
       *   }
       *
      */
    start (options = {}) {

        // koa实例
        const app = new Koa();

        // 应用配置
        app.options = options;

        // 基础路径(项目的根目录)
        app.baseDir = process.cwd();
        // 业务文件路径
        app.businessPath = path.resolve(app.baseDir, `.${sep}app`);

        // 初始化环境配置
        app.env = env()
        console.log(`-- [start] env: ${app.env.get()} --`)
        // 加载 middleware
        middlewareLoader(app)
        console.log(`-- [start] load middleware done --`)

        // 加载 router-schema
        routerSchemaLoader(app)
        console.log(`-- [start] load routerSchema done --`)

        // 加载 controller
        controllerLoader(app)
        console.log(`-- [start] load controller done --`)

        // 加载 service
        serviceLoader(app)
        console.log(`-- [start] load service done --`)

        // 加载 config
        configLoader(app)
        console.log(`-- [start] load config done --`)

        // 加载 extend
        extendLoader(app)
        console.log(`-- [start] load extend done --`)
        // 注册elpis全局中间件
         const elpisMiddlewarePath = path.resolve(__dirname, `..${sep}app${sep}middleware`);
         const elpisMiddleware = require(elpisMiddlewarePath);
         elpisMiddleware(app);   
         console.log(`-- [start] load global elpis middleware done --`)

        // 注册业务全局中间件
        try {
             require(`${app.businessPath}${sep}middleware.js`)(app);
            console.log(`-- [start] load global business  middleware done --`)
        } catch (e) {
            console.log(`-- [exception] there is no global business middleware file. --`)
        }
        // 注册路由
        routerLoader(app)
        console.log(`-- [start] load router done --`)

        // 启动服务
        try {
            const port = process.env.PORT || 8080;
            const host = process.env.IP || '0.0.0.0';
            app.listen(port, host)
        } catch (e) {
            console.error(e);
        }

        return app;
    }
}
