// 加载 app/controller 下的所有控制器，放到 app.controller
const glob = require('glob')

const path = require('path')
const { sep } = path


module.exports = (app)=>{
    const controller = {}

      // 加载一个文件
      function handleFile (file) {
        // 从文件路径得到名字
        let name  = path.resolve(file)
        // app/controller/order/order-item.js => order/order-item
    
        name = name.substring(name.lastIndexOf(`controller${sep}`) + `controller${sep}`.length, name.lastIndexOf('.'))
        // 短横线改驼峰：order-item => orderItem
        name = name.replace(/[_-][a-z]/ig, (s)=> s.substring(1).toUpperCase());
        // 按目录一层层挂上去，得到 app.controller.order.orderItem
        let tempController = controller
        const names = name.split(sep)
        for(let i = 0, len = names.length; i < len; ++i){
            if(i === len - 1){
                const ControllerMoule = require(path.resolve(file))(app)
                tempController[names[i]] = new ControllerMoule()
            }else{
                if(!tempController[names[i]]){
                    tempController[names[i]] = {}
                }
                tempController = tempController[names[i]]
            }
        }
       }
        // 先加载框架自带的
        const elpisControllerPath = path.resolve(__dirname, `..${sep}..${sep}app${sep}controller`);
        const elpisFileList = glob.sync(path.resolve(elpisControllerPath , `.${sep}**${sep}**.js`))
        elpisFileList.forEach(file => handleFile(file))
            // 再加载业务项目的，同名会覆盖框架的
        const businessControllerPath = path.resolve(app.businessPath, `.${sep}controller`);
        const businessFileList = glob.sync(path.resolve(businessControllerPath , `.${sep}**${sep}**.js`))
        businessFileList.forEach(file => handleFile(file))
            
   app.controller = controller
} 