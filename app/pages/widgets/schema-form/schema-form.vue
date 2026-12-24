<!-- 按配置生成的表单，新增和编辑都用它 -->
<template>
    <div v-if="schema && schema.properties" class="schema-form">
        <component
         v-for="(itemSchema,key) in schema.properties"
         :key="key"
         v-show="itemSchema && itemSchema.option && itemSchema.option.visible !== false"
         ref="formComList"
         :is="FormItemConfig[itemSchema && itemSchema.option && itemSchema.option.comType] && FormItemConfig[itemSchema.option.comType].component" 
         :schemaKey="key"
         :schema="itemSchema"
         :model="model ? model[key] : null"
         />
    </div>

</template>

<script setup>
import { ref,toRefs , provide } from 'vue'
import Ajv from 'ajv'
import FormItemConfig from './form-item-config.js'
const ajv = new Ajv()
// 校验工具，给里面的控件用
provide('ajv',ajv)

const props = defineProps({
        /**
         * 表单有哪些字段
         * {
         *  type:'object',
         *  properties:{
         *      key:{
         *          ...schema, // 标准 schema 配置，如 maxLength
         *          type:"",  //字段类型
         *          label:'', //字段中文名称
         *          option:{
         *              ...eleComponentConfig,// 标准 el-component 配置
         *              comType:'', // 用哪个控件，见 form-item-config.js
         *              visible:true, // 是否展示 默认为 true (false 表示不在表单中显示)
         *              disabled:false, // 是否禁用 默认为 false (true 表示禁用)
         *              default:'', //默认值
         *              // 当 comType === select 时生效
         *              enumList:[],//枚举列表
         *          },
         *      }, 
         *      ...
         *  },
         *  required:[] //必填字段
         * }
         */
        schema: Object,
        // 表单的初始值，编辑时传
        model: Object,
})
const { schema } = toRefs(props)

const formComList = ref([])
// 检查所有字段
const validate= ()=>{
    // 每一项都要校验，一次把所有错误标出来
    return formComList.value.map(component => component.validate()).every(Boolean)
}

// 取出填好的值
const getValue = ()=>{
    return formComList.value.reduce((dtoObj,component)=>{
        return {
            ...dtoObj,
            ...component.getValue()
        }
    },{})
}
defineExpose({
    validate,
    getValue
})
</script>


 
<style lang="less" >
 .schema-form{
    .form-item{
        display: grid;
        grid-template-columns: 96px minmax(0, 1fr);
        column-gap: 12px;
        margin-bottom: 20px;
        .item-label{
            align-self: start;
            justify-content: flex-end;
            min-height: 32px;
            line-height: 20px;
            padding: 6px 0;
            box-sizing: border-box;
            font-size: 14px;
            text-align: right;
            color: var(--el-text-color-regular);
            .required{
                margin-right: 4px;
                color: var(--el-color-danger);
            }
        }
        .item-value{
            .component{
                width: 100%;
            }
            .el-input-number .el-input__inner{
                text-align: left;
            }
            .valid-border{
                .el-input__wrapper,
                .el-select__wrapper,
                .el-textarea__inner,
                &.el-textarea .el-textarea__inner{
                    box-shadow: 0 0 0 1px var(--el-color-danger) inset;
                }
            }
        }
        // 错误信息放在控件下面，占用行间距，不挤动其他行
        .valid-tips{
            grid-column: 2;
            height: 0;
            overflow: visible;
            font-size: 12px;
            line-height: 20px;
            color: var(--el-color-danger);
        }
    }
 }
</style>
