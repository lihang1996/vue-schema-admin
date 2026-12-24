<!-- 搜索控件：下拉选择 -->
<template>
    <el-select
     v-model="dtoValue" 
     v-bind="schema.option"
     class="select"
     >
    <el-option
     v-for="item in schema.option?.enumList"
     :key="item.value"
     :label="item.label"
     :value="item.value"
     />
     </el-select>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'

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
    dtoValue.value = schema?.option?.default ?? schema?.option?.enumList[0]?.value
}

// 值变了告诉搜索栏
watch(() => dtoValue.value, (newVal) => {
    emit('change', {
        key: schemaKey,
        value: newVal
    })
})

defineExpose({ 
    getValue,
    reset
})


// 准备好了，告诉搜索栏
onMounted(()=>{
    reset()
    emit('loaded')
})



</script>

<style lang="less" scoped>

</style>