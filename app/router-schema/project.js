// 项目接口的参数规则
module.exports = {
   // 必须传 proj_key
   '/api/project':{
      get:{
        query:{
          type: 'object',
          properties:{
            proj_key:{
              type:'string',
            }
          },
          required:['proj_key']
        }
      }
    },
   // proj_key 可以不传
   '/api/project/list':{
    get:{
      query:{
        type: 'object',
        properties:{
          proj_key:{
            type:'string',
          }
        }
      }
    }
   },
   // 没有参数
   '/api/project/model_list':{
    get:{},
   }
}