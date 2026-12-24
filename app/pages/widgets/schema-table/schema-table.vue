<!-- 按配置生成的表格，带分页 -->
<template>
  <div class="schema-table">
    <div v-if="schema && schema.properties" class="table">
        <el-table v-loading="loading" :data="tableData" height="100%">
            <template v-for="(schemaItem, key) in schema.properties">
                <el-table-column
                    v-if="schemaItem.option.visible !== false"
                    :key="key"
                    :prop="key"
                    :label="schemaItem.label"
                    v-bind="schemaItem.option"
                >
                    <template #default="{ row }">
                        <schema-value :value="row[key]" :option="schemaItem.option" />
                    </template>
                </el-table-column>
            </template>
            <el-table-column
                v-if="buttons?.length > 0"
                label="操作"
                fixed="right"
                :width="operationWidth"
            >
                <template #default="{ row }">
                    <div class="operation">
                        <el-button
                            v-for="item in rowButtons(row).shown"
                            :key="item.label"
                            link
                            v-bind="buttonProps(item)"
                            @click="operationHandler({ btnConfig: item, rowData: row })"
                        >
                            {{ item.label }}
                        </el-button>
                        <el-dropdown v-if="rowButtons(row).more.length > 0" trigger="click" @command="item => operationHandler({ btnConfig: item, rowData: row })">
                            <el-button link type="primary">更多<el-icon><ArrowDown /></el-icon></el-button>
                            <template #dropdown>
                                <el-dropdown-menu>
                                    <el-dropdown-item v-for="item in rowButtons(row).more" :key="item.label" :command="item">{{ item.label }}</el-dropdown-item>
                                </el-dropdown-menu>
                            </template>
                        </el-dropdown>
                    </div>
                </template>
            </el-table-column>
        </el-table>
    </div>
    <el-pagination
        class="pagination"
        :current-page="currentPage"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="total"
        layout="total,sizes,prev,pager,next,jumper"
        @size-change="onPageSizeChange"
        @current-change="onCurrentPageChange"
    />
  </div>
</template>

<script setup>
import {
    ref,
    toRefs,
    computed,
    watch,
    onMounted,
    onBeforeUnmount,
} from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
import $curl from '$elpisCommon/curl.js'
import { matchRule } from '$elpisCommon/utils.js'
import SchemaValue from '../schema-value/schema-value.vue'
const props = defineProps({
    /**
     * 有哪些列
     * {
                type:'object',
                properties:{
                    key:{
                        ...schema, //标准 schema配置
                        type:"",  //字段类型
                        label:'', //字段中文名称
                        // 这一列怎么显示
                        tableOption:{
                            ...elTableColumnConfig,// 标准 el-table-column 配置
                            visible:true, //是否显示
                            comType:'', // 展示方式 tag / amount，见 schema-value.vue
                            enumList:[], // 把值换成文字
                        },
                    },
                    ...
                }
            }
     */
    schema: Object,

    // 接口地址，列表会请求 api/list
    api: String,

    // 搜索条件
    apiParams: Object,

    /**
     * 每行的按钮
     * [{
        label:'', //按钮名称
        eventKey:'', //按钮事件
        eventOption:{}, //按钮配置
        visibleWhen:{ field, value, operator }, //可选 满足条件的行才显示这个按钮
        ...elButtonConfig, //标准 el-button 配置
       }, ...]
     */
    buttons: Array,
})
const { schema, api, buttons, apiParams } = toRefs(props)
const emit = defineEmits(['operate'])

// 每行最多直接放 3 个按钮，再多就收进「更多」
const MAX_BUTTONS = 3
const rowButtons = (row) => {
    const list = buttons.value.filter(item => matchRule(item.visibleWhen, row))
    if (list.length <= MAX_BUTTONS) return { shown: list, more: [] }
    return { shown: list.slice(0, MAX_BUTTONS - 1), more: list.slice(MAX_BUTTONS - 1) }
}
// 只把 el-button 认识的配置传下去
const buttonProps = ({ label, eventKey, eventOption, visibleWhen, ...rest }) => rest

// 按钮列要多宽
const operationWidth = computed(() => {
    const labels = (buttons.value ?? []).map(item => item.label)
    const shown = labels.length > MAX_BUTTONS ? [...labels.slice(0, MAX_BUTTONS - 1), '更多+'] : labels
    // 每个字 14px，按钮之间 12px，单元格左右留白 24px
    return Math.max(80, shown.reduce((width, label) => width + label.length * 14 + 12, 24))
})

const loading = ref(false)
const tableData = ref([])
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

onMounted(() => {
    initData()
})

watch([schema, api, apiParams], () => {
    initData()
}, { deep: true })

// 换了页面，旧数据不能留在新表头下面
watch(api, () => {
    tableData.value = []
    total.value = 0
})

// 切换页面时 schema、api、查询条件会接连变化，合并成一次请求
let timerId = null
// 从第一页重新查
const initData = () => {
    currentPage.value = 1
    clearTimeout(timerId)
    timerId = setTimeout(loadTableData, 50)
}
onBeforeUnmount(() => clearTimeout(timerId))

// 只采用最后一次请求的结果，先发后到的直接丢弃
let requestId = 0
// 查当前页
const loadTableData = async () => {
    if (!api.value) return

    const id = ++requestId
    showLoading()

    // 没填的和「全部」不用传
    const filteredParams = {}
    Object.entries(apiParams.value ?? {}).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '' && value !== 'all' && value !== '-999') {
            filteredParams[key] = value
        }
    })

    try {
        const res = await $curl({
            method: 'get',
            url: `${api.value}/list`,
            query: {
                page: currentPage.value,
                size: pageSize.value,
                ...filteredParams
            },
            errorMessage: '列表加载失败，请稍后重试'
        })
        if (id !== requestId) return

        tableData.value = Array.isArray(res?.data) ? res.data : []
        total.value = res?.metadata?.total ?? tableData.value.length

        // 删掉了最后一页仅剩的数据，退回到有数据的那一页
        const lastPage = Math.max(1, Math.ceil(total.value / pageSize.value))
        if (currentPage.value > lastPage) {
            currentPage.value = lastPage
            await loadTableData()
        }
    } catch {
        // 错误提示在 curl 里统一弹出，表格保留原来的数据
    } finally {
        if (id === requestId) hideLoading()
    }
}

const showLoading = () => {
    loading.value = true
}
const hideLoading = () => {
    loading.value = false
}

// 点了某行的按钮
const operationHandler = ({ btnConfig, rowData }) => {
    emit('operate', { btnConfig, rowData })
}
// 改每页条数
const onPageSizeChange = (size) => {
    pageSize.value = size
    currentPage.value = 1
    loadTableData()
}
// 翻页
const onCurrentPageChange = (page) => {
    currentPage.value = page
    loadTableData()
}
defineExpose({
    initData,
    loadTableData,
    showLoading,
    hideLoading
})

</script>

<style lang="less" scoped>
.schema-table {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;

  // 表格自己滚动，表头和分页始终可见
  .table {
    flex: 1;
    min-height: 0;
  }

  .operation {
    display: flex;
    align-items: center;
    gap: 12px;

    .el-button {
      margin: 0;
      padding: 0;
    }
  }

  .pagination {
    flex-shrink: 0;
    justify-content: flex-end;
    padding-top: 12px;
  }
}
</style>
