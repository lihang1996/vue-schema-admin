const path = require('path')
const { sep } = path

/**
 * 加载配置，放到 app.config
 * 先读默认配置，再用当前环境的配置覆盖：
 *   默认 config/config.default.js
 *   本地 config/config.local.js
 *   测试 config/config.beta.js
 *   生产 config/config.prod.js
 */

module.exports = (app)=>{

    // 框架自带的默认配置
    const elpisConfigPath = path.resolve(__dirname, `..${sep}..${sep}config`);
    let defaultConfig =  require(path.resolve(elpisConfigPath, `.${sep}config.default.js`))

    // 业务项目的默认配置，同名的覆盖框架的
    const businessConfigPath = path.resolve(process.cwd(), `.${sep}config`)

    try {
        defaultConfig ={
            ...defaultConfig,
            ...require(path.resolve(businessConfigPath, `.${sep}config.default.js`))
        }
    } catch (e) {
        console.log(`--- [exception] three is no default.config file --`)
    }

    // 当前环境的配置
    let envConfig = {} 
    try {
        if(app.env.isLocal()){ // 本地
            envConfig = require(path.resolve(businessConfigPath, `.${sep}config.local.js`))
        }else if(app.env.isBeta()){ // 测试
            envConfig = require(path.resolve(businessConfigPath, `.${sep}config.beta.js`))
        }else if(app.env.isProduction()){ // 生产
            envConfig = require(path.resolve(businessConfigPath, `.${sep}config.prod.js`))
        }
    } catch (error) {
        console.error(`env.config.js: ${error}`)
    }
    
    app.config = Object.assign({},defaultConfig, envConfig)
}
