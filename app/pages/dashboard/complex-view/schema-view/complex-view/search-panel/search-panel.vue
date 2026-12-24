<!-- 列表页的搜索区 -->
<template>
    <el-card class="search-panel">
       <schema-search-bar
        :schema="searchSchema" 
        @search="onSearch" 
        @reset="onReset"
        @load="onLoad" />
    </el-card>
   
</template>

<script setup>
import { inject } from 'vue'
import SchemaSearchBar from '$elpisWidgets/schema-search-bar/schema-search-bar.vue'
const { searchSchema, restoreSearchDefault } = inject('schemaViewData')

const emit = defineEmits(['search', 'reset'])
 
// 搜索栏准备好了，查第一次
const onLoad = (searchValObj)=>{
    restoreSearchDefault()
    emit('search' , searchValObj)
}

const onSearch = (searchValObj)=>{
    emit('search' , searchValObj)
}

// 重置后按初始条件重新查询
const onReset = (searchValObj)=>{
    emit('reset' , searchValObj)
    emit('search' , searchValObj)
}


</script>

<style lang="less" scoped>
.search-panel {
  flex-shrink: 0;
}
</style>
