<!-- 编辑抽屉 -->
<template>
    <el-drawer
     v-model="isShow"
     direction="rtl"
     :destroy-on-close="true"
     :size="560" 
     >
        <template #header>
            <span>{{ title }}</span>
        </template>
        <template #default>
            <SchemaForm  
            ref="schemaFormRef"
            v-loading="loading" 
            :schema="components[name]?.schema" 
            :model="dtoModel"
            />
        </template>
        <template #footer>
            <el-button @click="close">取消</el-button>
            <el-button
            type="primary"
            :loading="loading"
            @click="save"
            >
            {{ saveBtnText }}
            </el-button>
       </template>
    </el-drawer>
</template>

<script setup>
import{ ref ,inject} from 'vue'
import { ElMessage } from 'element-plus'
import $curl from '$elpisCommon/curl.js'
import SchemaForm from '$elpisWidgets/schema-form/schema-form.vue'

const { api, components } = inject('schemaViewData')

const emit = defineEmits(['command'])
// 弹窗名字，配置里用它来打开
const name = ref('editForm')

const schemaFormRef = ref(null)
const isShow = ref(false)
const loading = ref(false)
const title = ref('')
const saveBtnText = ref('')
const mainKey = ref('')
const mainValue = ref('')
const dtoModel = ref({})

// 打开，并取这一行的最新数据
const show = (rowData)=>{
    const { config} = components.value[name.value]

    title.value = config.title
    saveBtnText.value = config.saveBtnText
    mainKey.value = config.mainKey // 主键字段，如 product_id
    mainValue.value = rowData[config.mainKey] // 主键的值
    dtoModel.value = {}

    isShow.value = true

    fetchFormData()
}
 // 关闭
 const close = ()=>{
    isShow.value = false
 }

// 取数据填到表单里
const fetchFormData = async ()=>{
    if(loading.value){
        return
    }
    loading.value = true
  const res = await $curl({
        method: 'get',
        url: api.value,
        query:{
            [mainKey.value]:mainValue.value
        }
    }).catch(() => null)
    loading.value = false
    if(!res || !res.success || !res.data){
        return
    }
    dtoModel.value = res.data
  
}

// 保存
const save = async ()=>{
    // 保存成功后抽屉还有一段关闭动画，这时再点保存不能重复提交
    if(!isShow.value || loading.value){
        return
    }
    if(!schemaFormRef.value.validate()){
        return
    }
   loading.value = true
   const res = await $curl({
    method: 'put',
    url: api.value,
    data:{
        [mainKey.value]:mainValue.value,
        ...schemaFormRef.value.getValue(),
    },
    errorMessage: '保存失败，请稍后重试'
   }).catch(() => null)
   loading.value = false
   if (!res || !res.success){
    return
   }
    ElMessage.success('保存成功')
    close()
    emit('command', { event: 'loadTableData' })
}

defineExpose({
    name,
    show
})
</script>

<style scoped>

</style>