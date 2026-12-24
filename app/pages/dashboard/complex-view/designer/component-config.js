// 页面设计器：能拖的组件，以及父子之间怎么绑定数据
export const componentConfig = {
  // 页面容器，可以放子组件
  Page: {
    props: {
      title: {
        type: String,
        default: '新页面'
      },
      theme: {
        type: String,
        default: 'light'
      },
      data: {
        type: Object,
        default: () => ({})
      }
    },
    bindableProps: ['data'] // 可以被子组件绑定的属性
  },
  
  // 聊天组件，放在页面容器里
  ChatGroup: {
    props: {
      title: {
        type: String,
        default: '聊天组'
      },
      dataSource: {
        type: String,
        default: ''
      },
      maxHeight: {
        type: Number,
        default: 400
      }
    },
    // 定义数据绑定规则
    bindingRules: {
      dataSource: {
        type: 'parentData', // 绑定到父组件的data属性
        path: '' // 具体路径在实例化时设置
      }
    }
  }
}

// 新建一个组件
export const createComponent = (type, category, options = {}) => {
  const config = componentConfig[type]
  if (!config) throw new Error(`Unknown component type: ${type}`)
  
  const instance = {
    id: `${category}-${Date.now()}`,
    type,
    category,
    props: {},
    bindings: {},
    x: 0,
    y: 0,
    width: category === 'parent' ? 300 : 200,
    height: category === 'parent' ? 400 : 150,
    ...options
  }
  
  // 填上默认属性
  Object.entries(config.props).forEach(([key, prop]) => {
    instance.props[key] = options[key] ?? prop.default
  })
  
  return instance
}

// 让子组件用父组件的数据
export const createBinding = (childComponent, parentComponent, bindingPath) => {
  const config = componentConfig[childComponent.type]
  if (!config.bindingRules) return null
  
  const bindings = {}
  Object.entries(config.bindingRules).forEach(([propName, rule]) => {
    if (rule.type === 'parentData') {
      bindings[propName] = {
        type: 'parentData',
        parentId: parentComponent.id,
        path: bindingPath
      }
    }
  })
  
  return bindings
}

// 按路径取出绑定的数据，如 a.b.c
export const resolveBinding = (binding, parentComponent) => {
  if (!binding || !parentComponent) return null
  
  if (binding.type === 'parentData') {
    const path = binding.path.split('.')
    let value = parentComponent.props.data
    
    for (const key of path) {
      if (!value || typeof value !== 'object') return null
      value = value[key]
    }
    
    return value
  }
  
  return null
} 