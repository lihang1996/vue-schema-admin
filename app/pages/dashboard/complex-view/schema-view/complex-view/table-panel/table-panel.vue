<!-- 列表页的表格区：标题、按钮、表格 -->
<template>
    <el-card class="table-panel">
        <!-- 标题和按钮 -->
         <div class="operation-panel">
            <h2 class="title">{{ title }}</h2>
            <div class="buttons">
                <el-button :icon="Refresh" title="刷新" aria-label="刷新" @click="loadTableData" />
                <el-button
                v-for="item in tableConfig?.headerButtons"
                :key="item.eventKey"
                v-bind="item"
                @click="operationHandler({ btnConfig:item})">{{ item.label }}</el-button>
            </div>
         </div>
         <!-- 表格 -->
          <schema-table
            ref="schemaTableRef"
            :schema="tableSchema"
            :api="api"
            :apiParams="apiParams"
            :buttons="tableConfig?.rowButtons ?? []"
            @operate="operationHandler"
          ></schema-table>
    </el-card>
</template>

<script setup>
import { 
    ref ,
    inject
} from 'vue'
import { ElMessageBox, ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import $curl from '$elpisCommon/curl.js'
import SchemaTable from '$elpisWidgets/schema-table/schema-table.vue'

const emit = defineEmits(['operate'])
const { 
    title,
    api,
    apiParams,
    tableSchema,
    tableConfig,
} = inject('schemaViewData')

const schemaTableRef = ref(null)

// 这里自己处理的按钮，其余的交给外层
const EventHandlerMap = {
    remove: removeData
}

// 点了按钮
const operationHandler = ({ btnConfig, rowData }) => {
    const {eventKey} = btnConfig
    if(EventHandlerMap[eventKey]) {
        EventHandlerMap[eventKey]({ btnConfig, rowData })
    }else{
        emit('operate', { btnConfig, rowData })
    }
  
}
// 删除一行，先确认再请求
function removeData({ btnConfig, rowData }) {
    const { eventOption } = btnConfig
    if(!eventOption?.params) return

    const{ params} = eventOption

    const removeKey = Object.keys(params)[0]

    let removeValue 
    // 'schema::product_id' 表示取这一行的 product_id
    const removeValueList = params[removeKey].split('::')
    if(removeValueList[0] === 'schema' && removeValueList[1]) {
        removeValue = rowData[removeValueList[1]]
    }

    ElMessageBox.confirm(
        `${tableSchema.value?.properties?.[removeKey]?.label ?? removeKey} ${removeValue}，删除后无法恢复。`,
        '确定删除这条数据吗？',
        {
            confirmButtonText: '删除',
            confirmButtonClass: 'el-button--danger',
            cancelButtonText: '取消',
            type: 'warning',
        }
    ).then(async () => {
        schemaTableRef.value.showLoading();
        try {
            const res = await $curl({
                method: "delete",
                url: `${api.value}`,
                data: {
                    [removeKey]: removeValue,
                },
                errorMessage: "删除失败",
            });
            if(!res || !res.success || !res.data) {
                return
            }
            ElMessage.success('删除成功')
            await loadTableData()
        } finally {
            schemaTableRef.value.hideLoading()
        }
  }).catch(() => {
    // 点了取消，或请求失败（错误提示在 curl 里统一弹出）
  });
 }
// 刷新表格
const loadTableData = async () => {
    await schemaTableRef.value.loadTableData()
}

defineExpose({
    loadTableData,
})
</script>

<style lang="less" scoped>
.table-panel {
  flex: 1;
  min-height: 0;

  .operation-panel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;

    .title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .buttons {
      display: flex;
      gap: 8px;

      .el-button {
        margin: 0;
      }
    }
  }
}

:deep(.el-card__body) {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  padding: 12px 16px;
}
</style>
