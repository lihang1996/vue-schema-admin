const md5 = require('md5');
/**
 * 签名校验：前后端用同一个密钥算签名，对不上就返回 445
 * 密钥在前端能看到，只能防误调用，不能代替登录
 */
module.exports = (app)=>{
    return async (ctx, next)=>{
        // 只管接口，页面放行
        if(ctx.path.indexOf('/api/') < 0){
            return await next();
        }
        const { path, method} = ctx
        const { headers} = ctx.request
        const { s_sign: sSgin, s_t:st} = headers

        const signKey = 'njahuih2ib3i23bibhijbi1221ijbnibi4'
        const signature = md5(`${signKey}_${st}`)
        app.logger.info(`[${method} ${path}] signature: ${signature}`)
        
        // 没带签名、签名不对、超过 10 分钟，都拒绝
        if(!sSgin   || !st || signature !== sSgin.toLowerCase() || Date.now() -st > 600000){
            ctx.status = 200
            ctx.body ={
                success : false,
                message: 'signature not correct',
                code: 445
            }
            return
        }
 
        await next();
    }
}