<template>
    <el-tag v-if="option?.comType === 'tag' && enumItem" :type="enumItem.type || 'info'" disable-transitions>{{ enumItem.label }}</el-tag>
    <span v-else :class="{ 'schema-value-number': typeof value === 'number' }">{{ text }}</span>
</template>

<script setup>
/**
 * 按配置展示一个字段，表格（tableOption）与详情（detailPanelOption）共用
 * option: {
 *   comType: 'tag' | 'amount', // 可选。tag 状态标签；amount 金额，带千分位和两位小数
 *   enumList: [{ label, value, type }], // 可选。把值换成文字，type 是标签颜色，同 el-tag
 *   prefix: '¥', // 可选。amount 的货币符号
 *   toFixed: 2, // 可选。数字保留几位小数
 * }
 */
import { computed } from 'vue'
import { isEmpty } from '$elpisCommon/utils.js'

const props = defineProps({
    value: null,
    option: Object
})

const enumItem = computed(() => props.option?.enumList?.find(item => item.value === props.value))

const text = computed(() => {
    const { value, option } = props
    if (enumItem.value) return enumItem.value.label
    if (isEmpty(value)) return '-'
    if (option?.comType === 'amount' && !isNaN(value)) {
        return `${option.prefix ?? '¥'}${Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    }
    if (typeof value === 'number') {
        return option?.toFixed ? value.toFixed(option.toFixed) : value.toLocaleString('zh-CN')
    }
    return value
})
</script>

<style lang="less" scoped>
.schema-value-number {
  font-variant-numeric: tabular-nums;
}
</style>
