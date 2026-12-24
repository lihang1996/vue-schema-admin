// 加载 app/service 下的所有服务，放到 app.service
const glob = require('glob')

const path = require('path')
const { sep } = path


module.exports = (app)=>{

    const service = {}

    function handleFile (file) {
            // 从文件路径得到名字
            let name  = path.resolve(file)
            // app/service/order/order-item.js => order/order-item
        
            name = name.substring(name.lastIndexOf(`service${sep}`) + `service${sep}`.length, name.lastIndexOf('.'))
            // 短横线改驼峰：order-item => orderItem
            name = name.replace(/[_-][a-z]/ig, (s)=> s.substring(1).toUpperCase());
        
            // 按目录一层层挂上去，得到 app.service.order.orderItem
        
            let tempService = service
            const names = name.split(sep)
        
           for(let i = 0, len = names.length; i < len; ++i){
               if(i === len - 1){
                   const TempService = require(path.resolve(file))(app)
                   tempService[names[i]] = new TempService()
               }else{
                   if(!tempService[names[i]]){
                    tempService[names[i]] = {}
                   }
                   tempService = tempService[names[i]]
               }
           } 
          }
    // 先加载框架自带的
   const elpisServicePath = path.resolve(__dirname, `..${sep}..${sep}app${sep}service`);
   const elpisFileList = glob.sync(path.resolve(elpisServicePath , `.${sep}**${sep}**.js`))
   elpisFileList.forEach(file => handleFile(file))

    // 再加载业务项目的，同名会覆盖框架的
    const businessServicePath = path.resolve(app.businessPath, `.${sep}service`);

    const businessFileList = glob.sync(path.resolve(businessServicePath , `.${sep}**${sep}**.js`))
    businessFileList.forEach(file => handleFile(file))
   // 全部加载完再挂到 app 上
   app.service = service
} 