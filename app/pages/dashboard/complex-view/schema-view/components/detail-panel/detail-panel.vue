<!-- 详情抽屉 -->
<template>
    <el-drawer
        v-model="isShow"
        direction="rtl"
        :destroy-on-close="true"
        :size="560"
    >
        <template #header>
            <span>{{title}}</span>
        </template>
        <template #default>
            <el-descriptions v-loading="loading" :column="1" border>
                <el-descriptions-item
                v-for="(item,key) in components[name]?.schema?.properties"
                :key="key"
                :label="item.label"
                >
                    <schema-value :value="dotModel[key]" :option="item.option" />
                </el-descriptions-item>
            </el-descriptions>
        </template>
    </el-drawer>
</template>
<script setup>
import { ref , inject } from 'vue'
import $curl from '$elpisCommon/curl.js'
import SchemaValue from '$elpisWidgets/schema-value/schema-value.vue'

const {
    api,
    components
} = inject('schemaViewData')

// 弹窗名字，配置里用它来打开
const name = ref('detailPanel')

const isShow = ref(false)
const loading = ref(false)
const title = ref('')
const mainKey = ref('')
const mainValue = ref('')
const dotModel = ref({})


// 打开，并取这一行的最新数据
const show = (rowData)=>{
    const {config} = components.value[name.value]

    title.value = config.title
    mainKey.value = config.mainKey // 主键字段，如 product_id
    mainValue.value = rowData[config.mainKey] // 主键的值
    dotModel.value = {}

    isShow.value = true

    fetchFormData()
}


// 取详情
const fetchFormData = async ()=>{
    if(loading.value) return
    loading.value = true
    const res = await $curl({
        method:'get',
        url:api.value,
        query:{
            [mainKey.value]:mainValue.value
        }
    }).catch(() => null)
    loading.value = false

    if(!res || !res.success || !res.data) return

    dotModel.value = res.data
}

defineExpose({
    name,
    show
})
</script>
