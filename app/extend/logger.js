const log4js = require('log4js')

// 日志工具，用 app.logger 调用
module.exports = (app)=>{
    let logger

    if(app.env.isLocal()){
        // 本地直接打印
        logger = console
    }else{
        // 其他环境同时写到文件
        log4js.configure({
            appenders: {
                console:{
                    type:'console'
                },
                // 每天一个文件
                dateFile:{
                    type:'dateFile',
                    filename:'./logs/application.log',
                    pattern:'.yyyy-MM-dd'
                }
            },
            categories:{
                default:{
                    appenders:['console','dateFile'],
                    level:'trace'
                }
            }
        })
        logger = log4js.getLogger()
    }
    return logger
}