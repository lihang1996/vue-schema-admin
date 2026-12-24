// 加载 app/router-schema 下的接口参数规则，放到 app.routerSchema
const glob = require('glob')
const path = require('path')
const { sep } = path



module.exports = (app)=>{
    let routerSchema = {}
    // 把一个文件里的规则合并进来
    function handleFile (file) {
        routerSchema ={ 
            ...routerSchema,
            ...require(path.resolve(file))
        }
  }
    // 先加载框架自带的
    const elpisRouterSchemaPath = path.resolve(__dirname, `..${sep}..${sep}app${sep}router-schema`);
    const elpisFileList = glob.sync(path.resolve(elpisRouterSchemaPath , `.${sep}**${sep}**.js`))
    elpisFileList.forEach(file => handleFile(file))

     // 再加载业务项目的，同一个地址会覆盖框架的
     const businessRouterSchemaPath = path.resolve(app.businessPath, `.${sep}router-schema`);
     const businessFileList = glob.sync(path.resolve(businessRouterSchemaPath , `.${sep}**${sep}**.js`))
     businessFileList.forEach(file => handleFile(file))

      
     app.routerSchema = routerSchema
}