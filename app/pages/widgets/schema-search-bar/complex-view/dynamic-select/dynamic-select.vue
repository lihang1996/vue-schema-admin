<!-- 搜索控件：下拉选择，选项从接口取 -->
<template>
    <el-select
     v-model="dtoValue" 
     v-bind="schema.option"
     class="dynamic-select"
     >
    <el-option
     v-for="item in enumList"
     :key="item.value"
     :label="item.label"
     :value="item.value"
     />
     </el-select>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import $curl from '$elpisCommon/curl.js'

 const { schemaKey, schema } = defineProps({
    schemaKey:String,
    schema:Object
 })

 const emit = defineEmits(['loaded', 'change'])
const dtoValue = ref() 
 // 取值，没选就不返回
 const getValue = ()=>{
    return dtoValue.value !== undefined ? {
        [schemaKey]:dtoValue.value
    } :{ }
 }

// 恢复默认值
const reset = ()=>{
    dtoValue.value = schema?.option?.default ?? enumList.value[0]?.value
}

const enumList = ref([])
// 取选项
const fetchEnumList = async ()=>{
    const res = await $curl({
        method:'get',
        url:schema.option?.api,
        errorMessage:`${schema.label}选项加载失败`
    })
    if(res?.data?.length>0){
        enumList.value.push(...res.data)
    }
}

// 值变了告诉搜索栏
watch(() => dtoValue.value, (newVal) => {
    emit('change', {
        key: schemaKey,
        value: newVal
    })
})

onMounted( async ()=>{
    try {
        await fetchEnumList()
    } finally {
        // 选项加载失败也要通知，否则整个列表都不会查询
        reset()
        emit('loaded')
    }
})
 

defineExpose({ 
    getValue,
    reset
})

</script>

<style lang="less" scoped>

</style>