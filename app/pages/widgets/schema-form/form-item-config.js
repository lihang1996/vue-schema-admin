// 表单能用的控件
import input from './compies-view/input/input.vue'
import inputNumber from './compies-view/input-number/input-number.vue'
import select from './compies-view/select/select.vue'


// 业务项目自己加的
import BusinessFormItemConfig from '$businessFormItemConfig'
const FormItemConfig = {
    input:{
        component:input,
    },
    inputNumber:{
        component:inputNumber,
    },
    select:{
        component:select,
    }
}

export default {
    ...FormItemConfig,
    ...BusinessFormItemConfig
}