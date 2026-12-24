// 框架对外的入口：业务项目用到的东西都从这里导出
const ElpisCore = require('./eipis-core')
// 前端的开发和打包
const FEBuildDev = require('./app/vite/dev.js')
const FEBuildProd = require('./app/vite/prod.js')

module.exports = {
    // 控制器和服务的基类，业务代码继承它们
    Controller:{
        Bass: require('./app/controller/base.js'),
    },
    Service:{
        Bass: require('./app/service/base.js'),
    },

    /**
     * 处理前端代码
     * @param env local 启动开发服务，prod 打包
     */
     frontendBuild(env) {
        if(env === 'local') {
            return FEBuildDev()
        } else if(env === 'prod') {
            return FEBuildProd()
        }
    },
       
    /**
     * 启动后端服务
     * @param option 项目配置，原样传给 eipis-core
     */
    serverStart(option = {}) {
        const app = ElpisCore.start(option)
        return app
    }
}
