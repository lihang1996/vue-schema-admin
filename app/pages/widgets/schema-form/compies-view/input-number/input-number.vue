<!-- 表单控件：数字输入框 -->
<template>
    <el-row type="flex" align="middle" class="form-item">
        <!-- 字段名，必填的前面加星号 -->
        <el-row class="item-label" justify="end">
            <el-row 
             v-if="schema?.option?.required"
             type="flex"
             class="required">
             *
            </el-row>
            {{ schema?.label }}
        </el-row>
        <!-- 输入 -->
        <el-row class="item-value">
            <el-input-number
             v-model="dtoValue"
             v-bind="schema?.option"
             :controls="false"
             class="component"
             :placeholder="placeholder"
             :class="validTips ? 'valid-border' : '' "
             @focus="onFocus"
             @blur="onBlur"
             >
            </el-input-number>
        </el-row>
        <!-- 错误提示 -->
        <el-row v-if="validTips" class="valid-tips">
            {{ validTips }}
        </el-row>
    </el-row>
</template>
<script setup>
import { ref , toRefs , watch, inject, onMounted } from 'vue'
import { isEmpty } from '$elpisCommon/utils.js'
const ajv = inject('ajv')
const props = defineProps({
    schemaKey: String, 
    schema: Object,
    model: Number,
})
const { schemaKey, schema } = props
const emit = defineEmits(['change'])
const { model } = toRefs(props)

const name = ref('inputNumber')
// 当前的值
const dtoValue = ref()
// 值变了告诉表单
watch(dtoValue, (value) => emit('change', { key: schemaKey, value }))
const placeholder = ref('') 
// 错误提示，空就是没错
const validTips = ref(null)
// 填上初始值，没有就用默认值
const  initData = ()=>{
    dtoValue.value = model.value ?? schema?.option?.default
    validTips.value = null

    placeholder.value = schema.option?.placeholder ?? `请输入${schema.label}`
}

onMounted(()=>{
    initData()
})
watch([model,schema],()=>{
    initData()
},{
    deep:true
})

// 开始输入，先去掉错误提示
const onFocus = ()=>{
    validTips.value = null
}
// 输完离开，检查一次
const onBlur = ()=>{
    validate()
}

// 检查填得对不对
const validate= ()=>{
    validTips.value = null
    
    // 必填
    if(schema?.option?.required && isEmpty(dtoValue.value)){
        validTips.value = `请输入${schema.label}`
        return false
    }

    // 按配置里的规则检查，如长度、大小
    if(!isEmpty(dtoValue.value)){
        const validate = ajv.compile(schema)
        const valid = validate(dtoValue.value)
        if(!valid && validate.errors && validate.errors[0]){
            const { keyword, params } = validate.errors[0]
            if(keyword === 'type'){
                validTips.value = '请输入数字'
            }else if(keyword === 'minimum'){
                validTips.value = `不能小于 ${params.limit}`
            }else if(keyword === 'maximum'){
                validTips.value = `不能大于 ${params.limit}`
            }else{
                validTips.value = '不符合要求'
            }
            return false
        }
    }
    return true
}

// 取值，没填就不返回
const getValue = ()=>{
    return dtoValue.value !== undefined ? {
        [schemaKey]: dtoValue.value
    } : {}
}
defineExpose({
    validate,
    getValue,
    name
})

</script>
<style lang="less" scoped>
:deep(.el-input-number .el-input__inner){
    text-align: left;
}
</style>
