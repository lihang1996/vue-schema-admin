// 控制器基类，放公共方法
module.exports = (app)=> class BaseController {

    constructor(){
        this.app = app
        this.config = app.config
        this.service = app.service
    }

    // 成功时返回，列表的总数放在 metadata.total
    success(ctx,data={},metadata={}){
        ctx.status = 200
        ctx.body ={
            success : true,
            data,
            metadata
        }
    }

    // 失败时返回，message 会提示给用户
    fail(ctx,message,code){
        ctx.body ={
            success : false,
            message,
            code
        }
    }


}