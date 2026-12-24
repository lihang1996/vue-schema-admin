// 加载 app/middleware 下的中间件，放到 app.middlewares（这里只加载，不启用）
const glob = require('glob')
const path = require('path')
const { sep } = path


module.exports = (app)=>{
   const middlewares = {}
      // 加载一个文件
      function handleFile (file) {

        // 从文件路径得到名字
        let name  = path.resolve(file)
        // app/middleware/api-sign-verify.js => api-sign-verify
    
        name = name.substring(name.lastIndexOf(`middleware${sep}`) + `middleware${sep}`.length, name.lastIndexOf('.'))
        // 短横线改驼峰：api-sign-verify => apiSignVerify
        name = name.replace(/[_-][a-z]/ig, (s)=> s.substring(1).toUpperCase());
    
        // 按目录一层层挂上去
       
       let tempMiddleware = middlewares
       const names = name.split(sep)
       for(let i = 0, len = names.length; i < len; ++i){
           if(i === len - 1){
               tempMiddleware[names[i]] = require(path.resolve(file))(app)
           }else{
               if(!tempMiddleware[names[i]]){
                tempMiddleware[names[i]] = {}
               }
               tempMiddleware = tempMiddleware[names[i]]
           }
       }
      }

    // 先加载框架自带的
    const elpisMiddlewarePath = path.resolve(__dirname, `..${sep}..${sep}app${sep}middleware`);
    const elpisFileList = glob.sync(path.resolve(elpisMiddlewarePath , `.${sep}**${sep}**.js`))
    elpisFileList.forEach(file => handleFile(file))

    // 再加载业务项目的，同名会覆盖框架的
   const businessMiddlewarePath = path.resolve(app.businessPath, `.${sep}middleware`);
   const businessFileList = glob.sync(path.resolve(businessMiddlewarePath , `.${sep}**${sep}**.js`))
   businessFileList.forEach(file => handleFile(file))



   app.middlewares = middlewares
} 