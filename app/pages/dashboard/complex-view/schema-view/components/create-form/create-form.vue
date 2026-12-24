<!-- 新增抽屉 -->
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
        />
    </template> 
    <template #footer>
        <el-button @click="close">取消</el-button>
        <el-button type="primary" :loading="loading" @click="save">{{ saveBtnText }}</el-button>
    </template>
   
    </el-drawer>
</template>
  
<script setup> 
import {ref ,inject} from 'vue'
import { ElMessage } from 'element-plus'
import $curl from '$elpisCommon/curl.js'
import SchemaForm from '$elpisWidgets/schema-form/schema-form.vue'

const { api, components } = inject('schemaViewData')

const emit = defineEmits(['command'])

// 弹窗名字，配置里用它来打开
const name = ref('createForm')

const schemaFormRef = ref(null) 
const isShow = ref(false)
const loading = ref(false)
const title = ref('')
const saveBtnText = ref('')
// 打开
const show = ()=>{
    const { config} = components.value[name.value]

    title.value = config.title
    saveBtnText.value = config.saveBtnText
    isShow.value = true
}

// 保存
const save = async ( rowData )=>{
    // 保存成功后抽屉还有一段关闭动画，这时再点保存不能重复提交
    if(!isShow.value || loading.value){
        return
    }
    if(!schemaFormRef.value.validate()){
        return
    }
    loading.value = true
    const res = await $curl({
        method: 'post',
        url: api.value,
        data:{
            ...schemaFormRef.value.getValue(),
        },
        errorMessage: '保存失败，请稍后重试'
    }).catch(() => null) // 错误提示在 curl 里统一弹出，表单保留用户填的内容
    loading.value = false
    if(!res || !res.success){
        return
    }
    ElMessage.success('保存成功')
    close()
    emit('command', { event: 'loadTableData' })
}

// 关闭
const close = () => {
    isShow.value = false
}

defineExpose({
    name,
    show
})
  
</script>
  
<style lang="less" scoped>

</style>