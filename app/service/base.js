// 服务基类，放公共工具
const superagent = require('superagent')
module.exports = (app)=> class BaseService {
    constructor (){
        this.app = app
        this.config = app.config
        this.curl = superagent // 用来请求别的服务
    }

}