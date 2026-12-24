<!-- 按配置生成的列表页：上面搜索，中间表格，再加上弹窗 -->
<template>
  <el-row class="schema-view">
    <el-alert v-if="configErrors.length > 0" class="config-errors" type="error" title="模型配置有误" :closable="false" show-icon>
      <div v-for="item in configErrors" :key="item">{{ item }}</div>
    </el-alert>
    <search-panel
    v-if="searchSchema?.properties && Object.keys(searchSchema?.properties).length > 0"
    @search="onSearch"
    ></search-panel>
    <table-panel
    ref="tablePanelRef"
    @operate="onTableOperate"
    ></table-panel>
    <component 
     v-for="(item, key) in components"
     :key="key"
     :is="ComponentConfig[key]?.component"
     ref="comListRef"
     @command="onComponentCommand"
    ></component>
  </el-row>
</template>

<script setup> 
import { ref, provide } from 'vue'
import SearchPanel from './complex-view/search-panel/search-panel.vue'
import TablePanel from './complex-view/table-panel/table-panel.vue'
import ComponentConfig from './components/component-config.js'
import { useSchema } from './hooks/schema.js'

const {
   title,
   api,
   tableSchema,
   tableConfig,
   searchSchema,
   searchConfig,
   restoreSearchDefault,
   components,
   configErrors
} = useSchema()

const apiParams = ref({})
// 共享给搜索栏、表格和弹窗
provide('schemaViewData',{
  title,
  api,
  tableSchema, 
  tableConfig,
  searchSchema,
  searchConfig,
  restoreSearchDefault,
  apiParams,
  components
})

const tablePanelRef = ref(null)

const comListRef = ref([])


// 点了查询，表格会跟着重新请求
const onSearch = (searchValObj)=>{
  // 每次都是新对象，条件没变时点「查询」也会重新请求
  apiParams.value = { ...searchValObj }
}

// 按钮的 eventKey 对应的处理
const EventHandlerMap ={
  showComponent:showComponent
}
// 点了表格上的按钮
const onTableOperate = ( { btnConfig, rowData })=>{
  const { eventKey} = btnConfig
  if(EventHandlerMap[eventKey]){
    EventHandlerMap[eventKey]({ btnConfig, rowData })
  }
}
// 打开弹窗，comName 是弹窗的名字
function showComponent({ btnConfig, rowData }){
  const { comName } = btnConfig.eventOption
  if(!comName) {
    console.error('没有配置组件名称')
    return
  }
  const comRef = comListRef.value.find(item => item.name === comName)
  if(!comRef || typeof comRef.show !== 'function'){
    console.error(`找不到组件${comName}`)
    return
  } 
  comRef.show(rowData)
}

// 弹窗里保存成功后，刷新表格
const onComponentCommand = ( data) => {
  const { event } = data
  if(event === 'loadTableData'){
    tablePanelRef.value.loadTableData()
  }
}
</script>

<style lang="less" scoped>
.schema-view{
  display: flex;
  flex-direction: column;
  flex-wrap: nowrap;
  gap: 12px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 520px;
  padding: var(--app-page-padding);

  .config-errors {
    flex-shrink: 0;
  }
}
</style>
