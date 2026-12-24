// 搜索栏能用的控件
import input from './complex-view/input/input.vue'
import select from './complex-view/select/select.vue'
import dynamicSelect from './complex-view/dynamic-select/dynamic-select.vue'
import dateRange from './complex-view/date-range/date-range.vue'

// 业务项目自己加的
import BusinessSearchItemConfig from '$businessSearchItemConfig'
const SearchItemConfig = {
    input:{
        component:input,
    },
    select:{
        component:select,
    },
    dynamicSelect:{
        component:dynamicSelect,
    },
    dateRange:{    
        component:dateRange,
    }
}

export default {
    ...SearchItemConfig,
    ...BusinessSearchItemConfig
}