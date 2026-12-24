
// 参数校验：按 router-schema 里的规则检查请求，不符合就返回 442
const Ajv = require("ajv")
const ajv = new Ajv()

module.exports = (app)=>{
    const $schema = 'http://json-schema.org/draft-07/schema#'

    return async (ctx,next)=>{

          // 只管接口，页面放行
          if(ctx.path.indexOf('/api/') < 0){
            return await next();
        }
        // 请求里的各种参数
        const {body, query,headers} = ctx.request
        const { params,path,method} = ctx
        app.logger.info(`[${method} ${path}] body: ${JSON.stringify(body)} `)
        app.logger.info(`[${method} ${path}] query: ${JSON.stringify(query)} `)
        app.logger.info(`[${method} ${path}] params: ${JSON.stringify(params)} `)
        app.logger.info(`[${method} ${path}] headers: ${JSON.stringify(headers)} `)
        const schema = app.routerSchema[path]?.[method.toLowerCase()]
        // 这个接口没写规则，放行
        if(!schema ){
            return await next()
        }
        let valid = true

        // ajv 生成的检查函数
        let validate;
        
        // 请求头
        if(valid && headers && schema.headers){
            schema.headers.$schema = $schema
            validate = ajv.compile(schema.headers)
            valid = validate(headers)
        }
        // 请求体
         if(valid && body && schema.body){
            schema.body.$schema = $schema
            validate = ajv.compile(schema.body)
            valid = validate(body)
        }
        // 地址栏参数
        if(valid && query && schema.query){
            schema.query.$schema = $schema
            validate = ajv.compile(schema.query)
            valid = validate(query)
        }
        // 路径参数
        if(valid && params && schema.params){
            schema.params.$schema = $schema
            validate = ajv.compile(schema.params)
            valid = validate(params)
        }
        if(!valid){
            ctx.status = 200
            ctx.body ={
                success: false,
                message: `request validate fail: ${ajv.errorsText(validate.errors)}`,
                code:442
            }
            return
        }
         
        await next()
    }
} 