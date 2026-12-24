import ComponentConfig from '../components/component-config.js'
import SearchItemConfig from '$elpisWidgets/schema-search-bar/search-item-config.js'
import FormItemConfig from '$elpisWidgets/schema-form/form-item-config.js'

// 各配置可以用的控件，以及业务自己的控件在哪里注册
const COM_TYPES = {
    searchOption: { config: SearchItemConfig, file: 'widgets/schema-search-bar/search-item-config.js' },
    createFormOption: { config: FormItemConfig, file: 'widgets/schema-form/form-item-config.js' },
    editFormOption: { config: FormItemConfig, file: 'widgets/schema-form/form-item-config.js' },
}

/**
 * 检查当前页面用到的控件和弹窗是否都注册过，返回错误列表
 * 其余配置在服务启动时检查，见 model/validate.js
 */
export const checkConfig = ({ schema, componentConfig }) => {
    const errors = []
    const check = (name, config, where, file) => {
        if(config[name]?.component) return
        errors.push(`${where}${name ? `没有注册 ${name}` : '缺少 comType'}，可用的有 ${Object.keys(config).join('、')}。自己写的组件在 app/pages/${file} 里注册`)
    }

    for(const key in schema?.properties){
        for(const name in COM_TYPES){
            const option = schema.properties[key][name]
            if(option) check(option.comType, COM_TYPES[name].config, `字段 ${key} 的 ${name}：`, COM_TYPES[name].file)
        }
    }
    for(const name in componentConfig){
        check(name, ComponentConfig, 'componentConfig：', 'dashboard/complex-view/schema-view/components/component-config.js')
    }
    return errors
}
