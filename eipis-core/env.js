// 判断当前是什么环境，看的是 NODE_ENV
module.exports = (app)=>{

    return {
        // 本地
        isLocal(){
            return process.env.NODE_ENV === 'local'
        },

        // 测试
        isBeta(){
            return process.env.NODE_ENV === 'beta'
        },

        // 生产
        isProduction(){
            return process.env.NODE_ENV === 'production'
        },

        // 当前环境名，没设置就当本地
        get(){
            return process.env.NODE_ENV ?? 'local'
        },

    }
}