<!-- 搜索控件：日期范围 -->
<template>
    <el-date-picker
     v-model="dtoValue" 
     type="daterange"
     range-separator="至"
     unlink-panels
     v-bind="schema.option"
     :start-placeholder="'开始日期'"
     :end-placeholder="'结束日期'"
     class="date-range"
     >
     </el-date-picker>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import moment from 'moment'

 const { schemaKey, schema } = defineProps({
    schemaKey:String,
    schema:Object
 })

 const emit = defineEmits(['loaded', 'change'])
const dtoValue = ref([])
 // 取值，拆成 xx_start 和 xx_end 两个参数
 const getValue = ()=>{
    return dtoValue.value?.length === 2 ? {
        [`${schemaKey}_start`]:moment(dtoValue.value[0]).format('YYYY-MM-DD'),
        [`${schemaKey}_end`]:moment(dtoValue.value[1]).format('YYYY-MM-DD')
    } :{ }
 }

// 恢复默认值
const reset = ()=>{
    dtoValue.value = []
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