<!-- 按配置生成的搜索栏 -->
<template>
    <el-form
    v-if="schema && schema.properties"
    ref="formRef"
    :label-width="labelWidth"
    class="schema-search-bar"
    @submit.prevent="search">
        <!-- 搜索条件 -->
        <el-form-item
        v-for="(schemaItem,key) in schema.properties"
        :key="key"
        v-show="shownFields.includes(key)"
        :label="schemaItem.label"
        >
         <component
         ref="searchComList"
         :is="SearchItemConfig[schemaItem.option?.comType]?.component"
         :schemaKey="key"
         :schema="schemaItem"
         @loaded="handleChildLoaded"
         @change="handleFieldChange"
         />
        </el-form-item>
        <!-- 按钮 -->
        <div class="actions">
            <el-button type="primary" native-type="submit">查询</el-button>
            <el-button @click="reset">重置</el-button>
            <el-button v-if="showToggle" link type="primary" :aria-expanded="!collapsed" @click="toggle">
                {{ collapsed ? '展开' : '收起' }}
                <el-icon><ArrowDown v-if="collapsed" /><ArrowUp v-else /></el-icon>
            </el-button>
        </div>
    </el-form>
</template>

<script setup>
import { ref, toRefs, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { ArrowDown, ArrowUp } from '@element-plus/icons-vue'
import { matchRule, isEmpty } from '$elpisCommon/utils.js'
import SearchItemConfig from './search-item-config.js'

const props = defineProps({
    /**
     * 有哪些搜索条件
     * {
     *   type:'object',
          properties:{
             key:{
                ...schema, //标准 schema配置
                type:"",  //字段类型
                label:'', //字段中文名称
            },
            ...}
     */
     schema:Object,
})

const { schema } = toRefs(props)

const emit = defineEmits(['load','search','reset'])

const searchComList = ref([])
// 每个条件当前的值，visibleWhen 要用
const fieldValues = ref({})

// 取出所有条件，visibleWhen 不成立的不算
const getValue = ()=>{
    const values = searchComList.value.reduce((dtoObj, component) => ({ ...dtoObj, ...component?.getValue() }), {})
    const { properties } = schema.value
    // 日期范围会拆成 xxx_start 和 xxx_end 两个值
    const ruleOf = (key) => (properties[key] ?? properties[key.replace(/_(start|end)$/, '')])?.option?.visibleWhen
    return Object.fromEntries(Object.entries(values).filter(([key]) => matchRule(ruleOf(key), values)))
}

// 某个条件变了
const handleFieldChange = ({ key, value }) => {
    fieldValues.value[key] = value
}

// 当前条件下可用的字段：visible 为 false 的不显示，visibleWhen 不成立的不显示
const enabledFields = computed(() => Object.keys(schema.value?.properties ?? {}).filter(key => {
    const { option } = schema.value.properties[key]
    return option?.visible !== false && matchRule(option?.visibleWhen, fieldValues.value)
}))

// 收起时只留一行：一行能放几列就放几个字段，最后一列留给按钮；排在后面但已经填了条件的字段也留着
const FIELD_WIDTH = 270
const FIELD_GAP = 20
const formRef = ref(null)
const columns = ref(4)
const collapsed = ref(true)
const filledFields = ref([])
const canCollapse = computed(() => enabledFields.value.length > columns.value - 1)
const shownFields = computed(() => canCollapse.value && collapsed.value
    ? enabledFields.value.filter((key, index) => index < Math.max(1, columns.value - 1) || filledFields.value.includes(key))
    : enabledFields.value)
const showToggle = computed(() => canCollapse.value && (!collapsed.value || shownFields.value.length < enabledFields.value.length))

// 只在查询、重置和收起时更新，避免正在清空的字段突然消失
const updateFilledFields = async () => {
    await nextTick() // 等各控件把最新的值通知上来
    filledFields.value = enabledFields.value.filter(key => {
        const { option } = schema.value.properties[key]
        const value = fieldValues.value[key]
        return !isEmpty(value) && value !== (option?.default ?? option?.enumList?.[0]?.value)
    })
}
const toggle = () => {
    collapsed.value = !collapsed.value
    updateFilledFields()
}

// 标签宽度按最长的字段名算，各列对齐
const labelWidth = computed(() => {
    const longest = Math.max(0, ...shownFields.value.map(key => schema.value.properties[key].label?.length ?? 0))
    return `calc(${longest}em + 12px)`
})

let observer = null
onMounted(() => {
    if (!formRef.value) return
    observer = new ResizeObserver(([entry]) => {
        columns.value = Math.max(1, Math.floor((entry.contentRect.width + FIELD_GAP) / (FIELD_WIDTH + FIELD_GAP)))
    })
    observer.observe(formRef.value.$el)
})
onBeforeUnmount(() => observer?.disconnect())

// 已经准备好的控件数
let childComLoadedCount = 0

// 所有控件都准备好了，才查第一次
const handleChildLoaded = ()=>{
    childComLoadedCount++
    if(childComLoadedCount >= Object.keys(schema?.value?.properties).length){
        emit('load',getValue())
        updateFilledFields()
    }
}

// 点了查询
const search = ()=>{
    emit('search',getValue())
    updateFilledFields()
}

// 点了重置
const reset = ()=>{
    searchComList.value.forEach(component=>{
        component?.reset()
    })
    emit('reset', getValue())
    updateFilledFields()
}

defineExpose({
    reset,
    getValue
})


</script>

<style lang="less">
.schema-search-bar {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 12px 20px;

  .el-form-item {
    margin-bottom: 0;
  }

  // 每个控件都撑满自己那一格
  .el-form-item__content > .el-input,
  .el-form-item__content > .el-select,
  .el-form-item__content > .el-date-editor {
    width: 100%;
    box-sizing: border-box;
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    grid-column-end: -1;
  }
}
</style>
