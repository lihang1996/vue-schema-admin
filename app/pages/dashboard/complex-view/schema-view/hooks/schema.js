// 把模型里的 schemaConfig 拆成搜索、表格、弹窗各自要用的配置
import { ref , watch , onMounted , nextTick} from 'vue'
import { useRoute } from 'vue-router'
import { useMenuStore } from '$elpisStore/menu.js'
import { checkConfig } from './check-config.js'


export const useSchema = () => {
    const route = useRoute()
    const menuStore = useMenuStore()

    const title = ref('')
    const api = ref('')
    const tableSchema = ref({})
    const tableConfig = ref()
    const searchSchema = ref({})
    const searchConfig = ref()
    const components = ref({})
    const configErrors = ref([])

    // 被地址栏参数临时替换掉的搜索默认值
    let configDefaults = {}

    // 读取当前菜单的配置并拆开
    const buildData = () => {
        const {key, sider_key: siderKey} = route.query

        const mItem = menuStore.findMenuItem({
            key:'key',
            value:siderKey ?? key
        })

        if(mItem && mItem.schemaConfig){
            const { schemaConfig : sConfig } = mItem

            const configSchema = JSON.parse(JSON.stringify(sConfig.schema))

            title.value = mItem.name
            api.value = sConfig.api ?? ''
            configErrors.value = checkConfig(sConfig)

            tableSchema.value = {}
            tableConfig.value = undefined
            searchSchema.value = {}
            searchConfig.value = undefined
            components.value = {}
            configDefaults = {}

            nextTick(()=>{
                // 表格
                tableSchema.value = buildDtoSchema(configSchema,'table') 
                tableConfig.value = sConfig.tableConfig

                // 搜索栏，地址栏有同名参数就当默认值
                const dtoSearchSchema = buildDtoSchema(configSchema,'search')
                for(const key in dtoSearchSchema.properties){
                    if(route.query[key] !== undefined){
                        const { option } = dtoSearchSchema.properties[key]
                        configDefaults[key] = option.default
                        option.default = route.query[key]
                    }
                }
                searchSchema.value = dtoSearchSchema
                searchConfig.value = sConfig.searchConfig

                // 弹窗：{ 弹窗名: { schema, config } }
                const { componentConfig } = sConfig
                if(componentConfig && Object.keys(componentConfig).length > 0){
                    const dtoComponents = {}
                    for(const comName in componentConfig){
                        dtoComponents[comName] = {
                            schema: buildDtoSchema(configSchema,comName),
                            config:componentConfig[comName]
                        }
                    }
                    components.value = dtoComponents
                }


            })
        }
    }
    // 地址栏带入的条件只用于首次查询，之后换回配置的默认值，点「重置」才能清掉
    const restoreSearchDefault = () => {
        for(const key in configDefaults){
            searchSchema.value.properties[key].option.default = configDefaults[key]
        }
        configDefaults = {}
    }
    // 挑出写了 xxxOption 的字段，例如 table 挑出写了 tableOption 的
    const buildDtoSchema = (_schema,comName) => {
        

        if(!_schema?.properties) return {} 
        
        const dtoSchema = {
            type: 'object',
            properties:{}
        }
        // 逐个字段看
        for(const key in _schema.properties){
            const props = _schema.properties[key]
            if (props[`${comName}Option`]) {
                let dtoProps = {};
                // 字段本身的配置，去掉各种 xxxOption
                for (const pKey in props) {
                  if (pKey.indexOf("Option") < 0) {
                    dtoProps[pKey] = props[pKey];
                  }
                }
                // 只留当前要用的那个，统一叫 option
                dtoProps = Object.assign({}, dtoProps, { option: props[`${comName}Option`] });

                // 必填只管表单，搜索条件可以不填
                const { required } = _schema
                if(comName !== 'search' && required && required.find(item => item === key)){
                    dtoProps.option.required = true
                }
                dtoSchema.properties[key] = dtoProps;

            }
        }
   
        return dtoSchema
    }
    watch([
        ()=>route.query.key,
        ()=>route.query.sider_key,
        ()=>menuStore.menuList
    ],()=>{
        buildData()
    },{deep:true})

    onMounted(()=>{
        buildData()
    })
    return {
        title,
        api,
        tableSchema,
        tableConfig,
        searchSchema,
        searchConfig,
        restoreSearchDefault,
        components,
        configErrors
    }
}