// 公共小工具
/**
 * 判断 visibleWhen 条件是否成立，搜索栏、表单字段和表格行按钮共用
 * @param rule { field, value, operator } operator 默认 eq，可选 ne / gt / gte / lt / lte / in
 * @param values 当前的数据，从中取 field 对应的值
 */
export const matchRule = (rule, values = {}) => {
    if (!rule) return true
    const { field, value: targetValue, operator = 'eq' } = rule
    const currentValue = values[field]

    switch (operator) {
        case 'ne':
            return String(currentValue) !== String(targetValue)
        case 'gt':
            return Number(currentValue) > Number(targetValue)
        case 'gte':
            return Number(currentValue) >= Number(targetValue)
        case 'lt':
            return Number(currentValue) < Number(targetValue)
        case 'lte':
            return Number(currentValue) <= Number(targetValue)
        case 'in':
            return Array.isArray(targetValue) && targetValue.includes(currentValue)
        default:
            return String(currentValue) === String(targetValue)
    }
}

/** 是否没有填写，0 和 false 算已填写 */
export const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

export default { matchRule, isEmpty }
