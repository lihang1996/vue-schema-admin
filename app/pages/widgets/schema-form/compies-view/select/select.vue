<!-- 表单控件：下拉选择 -->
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
           <el-select
            v-model="dtoValue"
            :placeholder="`请选择${schema?.label}`"
            v-bind="schema?.option"
            class="component"
            :class="validTips ? 'valid-border' : '' "
            @change="onChange"
           >
            <el-option
             v-for="item in schema?.option?.enumList"
             :key="item.value"
             :label="item.label"
             :value="item.value"
            ></el-option>
        </el-select>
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
    model: null,
})
const { schemaKey, schema } = props
const emit = defineEmits(['change'])
const { model } = toRefs(props)

const name = ref('select')
// 当前的值
const dtoValue = ref()
// 值变了告诉表单
watch(dtoValue, (value) => emit('change', { key: schemaKey, value }))
// 错误提示，空就是没错
const validTips = ref(null)
// 填上初始值，没有就用默认值
const  initData = ()=>{
    dtoValue.value = model.value ?? schema?.option?.default
    validTips.value = null
}

onMounted(()=>{
    initData()
})
watch([model,schema],()=>{
    initData()
},{
    deep:true
})



// 检查填得对不对
const validate= ()=>{
    validTips.value = null

    // 必填
    if(schema?.option?.required && isEmpty(dtoValue.value)){
        validTips.value = `请选择${schema.label}`
        return false
    }

    // 选的值要在选项里
    if(!isEmpty(dtoValue.value)){
        let dtoEnum = []
        if(schema?.option?.enumList){
            dtoEnum = schema?.option?.enumList.map(item=>item.value)
        }
       const validate = ajv.compile({
        schema,
        ... { enum :dtoEnum }
       }); 
       const valid = validate(dtoValue.value)
       if(!valid && validate.errors && validate.errors[0]){
        if(validate.errors[0].keyword === 'enum'){
            validTips.value = `请重新选择${schema.label}`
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
// 选完检查一次
const onChange = ()=>{
    validate()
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
