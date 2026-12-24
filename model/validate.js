/**
 * 启动时检查模型配置，写错了直接报出文件和位置。
 * 只检查框架自己规定的部分；传给 Element Plus 的参数、业务自己加的键都不管。
 * 搜索控件、表单控件和弹窗是在前端注册的，由页面检查，见 schema-view/hooks/check-config.js
 */
const path = require('path')

const PROJECT_KEYS = ['name', 'desc', 'homePage', 'menu']
const MENU_KEYS = ['key', 'name', 'menuType', 'moduleType', 'subMenu', 'schemaConfig', 'siderConfig', 'iframeConfig', 'customConfig']
const SCHEMA_CONFIG_KEYS = ['api', 'schema', 'tableConfig', 'searchConfig', 'componentConfig']
const TABLE_CONFIG_KEYS = ['headerButtons', 'rowButtons']
const BUTTON_KEYS = ['label', 'eventKey', 'eventOption', 'visibleWhen']
const OPTION_KEYS = ['comType', 'enumList', 'visibleWhen']
// 字段上除了 xxxOption，其余是 JSON Schema 的关键字
const FIELD_KEYS = [
    'type', 'label', 'title', 'description', 'default', 'enum', 'const', 'format', 'pattern', 'minLength', 'maxLength',
    'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'items', 'minItems', 'maxItems', 'uniqueItems',
]
const MODULE_TYPES = ['schema', 'custom', 'iframe', 'sider']
const EVENT_KEYS = ['showComponent', 'remove']
const OPERATORS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in']
const SHOW_TYPES = ['tag', 'amount']
// 这几处的字段可以写 visibleWhen
const VISIBLE_OPTIONS = ['searchOption', 'createFormOption', 'editFormOption']

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// 两个单词差几个字母
const distance = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; ++i) {
        const next = [i]
        for (let j = 1; j <= b.length; ++j) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
        }
        row = next
    }
    return row[b.length]
}
// 最像的一个，差两个字母以内才算；太短的单词容易误判，不猜
const closest = (word, list) => list
    .filter(item => item.length > 5 && distance(word.toLowerCase(), item.toLowerCase()) <= 2)
    .sort((a, b) => distance(word, a) - distance(word, b))[0]

/** 检查一个项目，每发现一处错误调用一次 report(message, schemaConfig) */
const checkProject = (project, report) => {
    // 和已知配置项很像、又不完全一样的键，当作拼写错误
    const checkKeys = (config, known, where, add) => {
        Object.keys(config).filter(key => !known.includes(key)).forEach(key => {
            const guess = closest(key, known)
            if (guess) add(`${where}不认识 ${key}，是不是想写 ${guess}？`)
        })
    }
    // 值只能是列表里的某一个
    const checkOneOf = (value, list, where, name, add) => {
        if (!list.includes(value)) add(`${where}${value === undefined ? `缺少 ${name}` : `${name} 不能是 ${value}`}，可以写 ${list.join('、')}`)
    }

    // 检查显示条件
    const checkVisibleWhen = (rule, where, add) => {
        if (rule === undefined) return
        if (!rule?.field) add(`${where}visibleWhen 缺少 field`)
        if (rule?.operator !== undefined) checkOneOf(rule.operator, OPERATORS, `${where}visibleWhen 的 `, 'operator', add)
    }

    // 检查一个字段
    const checkField = (key, field, { properties, componentConfig }, menuWhere, add) => {
        const where = `${menuWhere}的字段 ${key}：`
        if (!isObject(field)) return add(`${where}要写成对象`)
        if (!field.label) add(`${where}缺少 label`)

        const options = ['tableOption', 'searchOption', ...Object.keys(componentConfig).map(name => `${name}Option`)]
        const known = [...options, ...FIELD_KEYS]
        checkKeys(field, known, where, add)
        Object.keys(field).filter(name => name.endsWith('Option') && !known.includes(name) && !closest(name, known)).forEach(name => {
            add(`${where}componentConfig 里没有 ${name.slice(0, -'Option'.length)}，${name} 不会生效`)
        })

        options.filter(name => field[name] !== undefined).forEach(name => {
            const option = field[name]
            if (!isObject(option)) return add(`${where}${name} 要写成对象`)
            checkKeys(option, OPTION_KEYS, `${where}${name} 里`, add)
            if (['tableOption', 'detailPanelOption'].includes(name) && option.comType !== undefined) {
                checkOneOf(option.comType, SHOW_TYPES, `${where}${name} 的 `, 'comType', add)
            }
            if (option.comType === 'select' && !Array.isArray(option.enumList)) add(`${where}${name} 用了 select，缺少 enumList`)
        })

        // 显示条件只能看同一个表单里的字段
        VISIBLE_OPTIONS.forEach(name => {
            const rule = field[name]?.visibleWhen
            checkVisibleWhen(rule, `${where}${name} 的 `, add)
            if (rule?.field && !properties[rule.field]?.[name]) add(`${where}${name} 的 visibleWhen 用到了 ${rule.field}，但 ${rule.field} 没有写 ${name}`)
        })
    }

    // 检查一个按钮
    const checkButton = (button, componentConfig, where, add) => {
        if (!isObject(button)) return add(`${where}要写成对象`)
        checkKeys(button, BUTTON_KEYS, where, add)
        if (!button.label) add(`${where}缺少 label`)
        checkOneOf(button.eventKey, EVENT_KEYS, where, 'eventKey', add)
        checkVisibleWhen(button.visibleWhen, where, add)

        const { comName, params } = button.eventOption ?? {}
        if (button.eventKey === 'showComponent') {
            const names = Object.keys(componentConfig)
            if (!comName) add(`${where}eventOption 缺少 comName`)
            else if (!names.includes(comName)) add(`${where}componentConfig 里没有 ${comName}${names.length ? `，现有 ${names.join('、')}` : ''}`)
        }
        if (button.eventKey === 'remove' && !/^schema::./.test(Object.values(params ?? {})[0])) {
            add(`${where}eventOption 要写成 { params: { 主键: 'schema::主键' } }`)
        }
    }

    // 检查一个列表页的配置
    const checkSchemaConfig = (config, where) => {
        const add = (message) => report(message, config)
        checkKeys(config, SCHEMA_CONFIG_KEYS, `${where}的 schemaConfig `, add)
        if (typeof config.api !== 'string') add(`${where}的 schemaConfig 缺少 api`)

        const componentConfig = config.componentConfig ?? {}
        const properties = config.schema?.properties
        if (!isObject(properties)) return add(`${where}的 schemaConfig 缺少 schema.properties`)
        Object.keys(properties).forEach(key => checkField(key, properties[key], { properties, componentConfig }, where, add))
        const { required = [] } = config.schema
        required.filter(key => !properties[key]).forEach(key => add(`${where}的 required 里有不存在的字段 ${key}`))

        const tableConfig = config.tableConfig ?? {}
        checkKeys(tableConfig, TABLE_CONFIG_KEYS, `${where}的 tableConfig `, add)
        TABLE_CONFIG_KEYS.filter(name => tableConfig[name] !== undefined).forEach(name => {
            if (!Array.isArray(tableConfig[name])) return add(`${where}的 ${name} 要写成数组`)
            tableConfig[name].forEach((button, i) => checkButton(button, componentConfig, `${where}的 ${name} 第 ${i + 1} 个按钮：`, add))
        })
    }

    // 页面按 key 查找菜单，整个项目里不能重复
    const menuKeys = new Set()
    const checkMenu = (list, parent, moduleTypes) => {
        if (!Array.isArray(list)) return report(`${parent}缺少菜单数组`)
        list.forEach((item, i) => {
            if (!item?.key) return report(`${parent}第 ${i + 1} 个菜单缺少 key`)
            const where = `菜单 ${item.key} `
            if (menuKeys.has(item.key)) report(`${where}的 key 重复了`)
            menuKeys.add(item.key)

            checkKeys(item, MENU_KEYS, where, report)
            if (!item.name) report(`${where}缺少 name`)
            // 写了 moduleType 就是页面，menuType 可以省略
            const menuType = item.menuType ?? (item.moduleType && 'module')
            if (!['group', 'module'].includes(menuType)) return checkOneOf(menuType, ['group', 'module'], where, 'menuType', report)
            if (menuType === 'group') return checkMenu(item.subMenu, `${where}的 subMenu `, moduleTypes)

            checkOneOf(item.moduleType, moduleTypes, where, 'moduleType', report)
            if (item.moduleType === 'sider') checkMenu(item.siderConfig?.menu, `${where}的 siderConfig.menu `, MODULE_TYPES.filter(type => type !== 'sider'))
            if (item.moduleType === 'custom' && !item.customConfig?.path) report(`${where}缺少 customConfig.path`)
            if (item.moduleType === 'iframe' && !item.iframeConfig?.path) report(`${where}缺少 iframeConfig.path`)
            if (item.moduleType === 'schema') {
                if (isObject(item.schemaConfig)) checkSchemaConfig(item.schemaConfig, where)
                else report(`${where}缺少 schemaConfig`)
            }
        })
    }

    checkKeys(project, PROJECT_KEYS, '', report)
    if (!project.name) report('缺少 name')
    checkMenu(project.menu, 'menu ', MODULE_TYPES)
}

/**
 * @param modelList 已经合并好的模型，结构见 model/index.js
 * @param modelPath 业务项目的 model 目录
 */
module.exports = (modelList, modelPath) => {
    // schemaConfig 单独写在一个文件里时，直接定位到那个文件
    const fileOf = (config) => Object.values(require.cache).find(({ filename, exports }) => exports === config && filename?.startsWith(modelPath))?.filename

    const errors = {} // { 文件: Set(错误) }
    modelList.forEach(({ model, project }) => {
        // 通用模型允许只写一半，由项目补全，所以检查的是合并后的项目；错误在通用模型里就有的，归到通用模型
        const modelErrors = new Map()
        if (model) {
            checkProject(model, (message, config) => modelErrors.set(message, fileOf(config) ?? path.join(modelPath, model.key, 'model.js')))
        }
        Object.values(project ?? {}).forEach(item => {
            checkProject(item, (message, config) => {
                const file = modelErrors.get(message) ?? fileOf(config) ?? path.join(modelPath, item.modelKey, 'project', `${item.key}.js`)
                errors[file] = (errors[file] ?? new Set()).add(message)
            })
        })
    })

    // 没有错误就结束，有就全部列出来
    const files = Object.keys(errors)
    if (files.length === 0) return
    const detail = files.map(file => [path.relative(path.dirname(modelPath), file), ...errors[file]].join('\n  ')).join('\n\n')
    throw new Error(`模型配置有误，请修改后重新启动\n\n${detail}\n`)
}
