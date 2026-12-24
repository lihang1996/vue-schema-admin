<!-- 搜索控件：文本输入框 -->
<template>
    <el-input
     v-model="dtoValue" 
     :placeholder="`请输入${schema.label}`"
     clearable
     v-bind="schema.option"
     class="input"
     />
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'

 const { schemaKey, schema } = defineProps({
    schemaKey:String,
    schema:Object
 })

 const emit = defineEmits(['loaded', 'change'])
const dtoValue = ref()
 // 取值，没填就不返回
 const getValue = ()=>{
    return dtoValue.value !== undefined ? {
        [schemaKey]:dtoValue.value
    } :{ }
 }

// 恢复默认值
const reset = ()=>{
    dtoValue.value =  schema?.option?.default
}

// 值变了告诉搜索栏
watch(() => dtoValue.value, (newVal) => {
    emit('change', {
        key: schemaKey,
        value: newVal
    })
})

// 准备好了，告诉搜索栏
onMounted(()=>{
    reset()
    emit('loaded')
})

defineExpose({
    getValue,
    reset
})


</script>

<style lang="less" scoped>

</style>