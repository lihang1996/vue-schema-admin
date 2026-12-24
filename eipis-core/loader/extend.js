// 加载 app/extend 下的扩展，直接挂到 app 上，比如 app.logger
const glob = require('glob')

const path = require('path')
const { sep } = path


module.exports = (app)=>{
    function handleFile (file) {
            // 从文件路径得到名字
            let name  = path.resolve(file)
            // app/extend/my-tool.js => my-tool
        
            name = name.substring(name.lastIndexOf(`extend${sep}`) + `extend${sep}`.length, name.lastIndexOf('.'))
            // 短横线改驼峰：my-tool => myTool
            name = name.replace(/[_-][a-z]/ig, (s)=> s.substring(1).toUpperCase());
        
            // 不能和 app 已有的属性重名
            for(const key in app){
                if(name === key){
                    console.warn(`【extend load error】 name: ${name} is already in app`)
                    return
                }
            }
        
            // 挂到 app 上
            app[name] = require(path.resolve(file))(app)
           }
     // 先加载框架自带的
   const elpisExtendPath = path.resolve(__dirname, `..${sep}..${sep}app${sep}extend`);
   const elpisFileList = glob.sync(path.resolve(elpisExtendPath , `.${sep}**${sep}**.js`))
   elpisFileList.forEach(file => handleFile(file)) 

    // 再加载业务项目的
   const businessExtendPath = path.resolve(app.businessPath, `.${sep}extend`);
   const businessFileList = glob.sync(path.resolve(businessExtendPath , `.${sep}**${sep}**.js`))
   businessFileList.forEach(file => handleFile(file))

} 