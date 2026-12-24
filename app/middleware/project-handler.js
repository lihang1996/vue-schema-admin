// 从请求头取出当前项目，放到 ctx.projKey

module.exports =  (app)=>{

    return async (ctx,next)=>{
    // 只有 /api/proj/ 开头的接口需要
    if(ctx.path.indexOf('/api/proj/') < 0){
        return await next()
    }
    const { proj_key: projKey } = ctx.request.headers

    // 没说是哪个项目，返回 446
    if(!projKey){
        ctx.status = 200
        ctx.body = {
            success:false,
            message:'proj_key not found',
            code:446,
        }
        return
    }

    ctx.projKey = projKey
    await next()
    }
}

