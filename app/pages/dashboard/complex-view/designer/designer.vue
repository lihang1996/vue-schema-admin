<!-- 页面设计器：从右边把组件拖到画布上，点一下改属性（目前没有菜单用到） -->
<template>
  <div class="designer-container">
    <div class="canvas" 
         @dragover.prevent 
         @drop="handleDrop"
         ref="canvas">
      <!-- 父组件区域 -->
      <div v-for="parent in parents" 
           :key="parent.id"
           :style="getComponentStyle(parent)"
           class="parent-component"
           :data-component-id="parent.id"
           @mousedown="startDrag($event, parent, 'parent')"
           @position-update="updatePosition($event, parent)">
        <div class="parent-header">
          {{ parent.props.title }}
          <button @click="editComponentProps(parent)">编辑属性</button>
        </div>
        <!-- 子组件容器 -->
        <div class="children-container"
             @dragover.prevent
             @drop="(e) => handleChildDrop(e, parent.id)">
          <div v-for="child in getChildrenForParent(parent.id)"
               :key="child.id"
               :style="getComponentStyle(child)"
               class="child-component"
               @click.stop="editComponentProps(child, parent)"
               @mousedown.stop="startDrag($event, child, 'child')"
               @position-update="updatePosition($event, child)">
            <div class="child-header">
              {{ child.props.title }}
              <span v-if="child.bindings.dataSource" class="binding-indicator">
                已绑定
              </span>
            </div>
            <div class="child-content">
              {{ getResolvedValue(child, parent) }}
            </div>
          </div>
        </div>
      </div>
      
      <!-- 对齐参考线 -->
      <div v-if="showGuides" class="alignment-guides">
        <div v-for="guide in guides" 
             :key="guide.id"
             :class="guide.type"
             :style="getGuideStyle(guide)">
        </div>
      </div>
    </div>
    
    <!-- 组件面板 -->
    <div class="components-panel">
      <div class="component-item"
           draggable="true"
           @dragstart="(e) => handleDragStart(e, 'parent', 'Page')"
           data-type="parent">
        页面容器
      </div>
      <div class="component-item"
           draggable="true"
           @dragstart="(e) => handleDragStart(e, 'child', 'ChatGroup')"
           data-type="child">
        聊天组件
      </div>
    </div>

    <!-- 属性编辑对话框 -->
    <div v-if="showPropDialog" class="prop-dialog">
      <div class="dialog-content">
        <h3>编辑{{ activeComponent.type }}属性</h3>
        <div v-for="(prop, key) in getComponentProps(activeComponent)" :key="key">
          <label>{{ key }}:</label>
          <template v-if="key === 'data' && activeComponent.type === 'Page'">
            <textarea v-model="prop.value" rows="4"></textarea>
          </template>
          <template v-else-if="key === 'dataSource' && activeComponent.type === 'ChatGroup'">
            <select v-model="prop.binding">
              <option value="">不绑定</option>
              <option v-for="path in getAvailableDataPaths(activeParent)"
                      :key="path"
                      :value="path">
                {{ path }}
              </option>
            </select>
          </template>
          <template v-else>
            <input :type="prop.type === 'Number' ? 'number' : 'text'"
                   v-model="prop.value">
          </template>
        </div>
        <div class="dialog-buttons">
          <button @click="savePropChanges">保存</button>
          <button @click="showPropDialog = false">取消</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { componentConfig, createComponent, createBinding, resolveBinding } from './component-config'
import { designerStorage } from './storage'
import { positionTracker } from './position-tracker'

export default {
  name: 'Designer',
  data() {
    return {
      parents: [],
      children: [],
      draggedComponentType: null,
      draggedComponentCategory: null,
      showPropDialog: false,
      activeComponent: null,
      activeParent: null,
      tempProps: null,
      autoSave: null,
      showGuides: false,
      guides: []
    }
  },
  created() {
    this.autoSave = designerStorage.createAutoSave(() => {
      this.saveState()
    })
    
    this.loadState()
  },
  methods: {
    // 从面板拖出组件
    handleDragStart(e, category, type) {
      this.draggedComponentCategory = category
      this.draggedComponentType = type
      e.dataTransfer.setData('text/plain', type)
    },
    
    // 放到画布上
    handleDrop(e) {
      e.preventDefault()
      if (this.draggedComponentCategory !== 'parent') return
      
      const rect = this.$refs.canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      const component = createComponent(this.draggedComponentType, 'parent', { x, y })
      this.parents.push(component)
      this.autoSave()
    },
    
    // 放到页面容器里
    handleChildDrop(e, parentId) {
      e.preventDefault()
      if (this.draggedComponentCategory !== 'child') return
      
      const parentEl = e.currentTarget
      const rect = parentEl.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      const component = createComponent(this.draggedComponentType, 'child', { x, y })
      component.parentId = parentId
      this.children.push(component)
      this.autoSave()
    },
    
    // 拖动已有的组件
    startDrag(event, component, category) {
      // 阻止文本选择
      event.preventDefault()
      
      // 获取目标元素
      const element = event.currentTarget
      
      // 启动位置追踪
      positionTracker.startDrag(element, event)
      
      // 显示对齐参考线
      this.showGuides = true
      
      // 更新参考线
      this.updateGuides(component, category)
    },
    
    // 拖动时记下新位置
    updatePosition(event, component) {
      const { x, y } = event.detail
      component.x = x
      component.y = y
      this.autoSave()
      
      // 更新参考线
      this.updateGuides(component, component.category)
    },
    
    // 算出要显示哪些对齐线
    updateGuides(component, category) {
      const guides = []
      const currentRect = component.element?.getBoundingClientRect()
      if (!currentRect) return
      
      const siblings = category === 'parent' ? this.parents : this.children
      
      siblings.forEach(sibling => {
        if (sibling.id === component.id) return
        
        const siblingRect = sibling.element?.getBoundingClientRect()
        if (!siblingRect) return
        
        // 水平对齐
        if (Math.abs(currentRect.top - siblingRect.top) < 5) {
          guides.push({
            id: `h-${sibling.id}-top`,
            type: 'horizontal',
            position: siblingRect.top
          })
        }
        
        if (Math.abs(currentRect.bottom - siblingRect.bottom) < 5) {
          guides.push({
            id: `h-${sibling.id}-bottom`,
            type: 'horizontal',
            position: siblingRect.bottom
          })
        }
        
        // 垂直对齐
        if (Math.abs(currentRect.left - siblingRect.left) < 5) {
          guides.push({
            id: `v-${sibling.id}-left`,
            type: 'vertical',
            position: siblingRect.left
          })
        }
        
        if (Math.abs(currentRect.right - siblingRect.right) < 5) {
          guides.push({
            id: `v-${sibling.id}-right`,
            type: 'vertical',
            position: siblingRect.right
          })
        }
      })
      
      this.guides = guides
    },
    
    // 对齐线的位置
    getGuideStyle(guide) {
      if (guide.type === 'horizontal') {
        return {
          top: `${guide.position}px`,
          left: 0,
          right: 0
        }
      } else {
        return {
          left: `${guide.position}px`,
          top: 0,
          bottom: 0
        }
      }
    },
    
    // 某个容器里的子组件
    getChildrenForParent(parentId) {
      return this.children.filter(child => child.parentId === parentId)
    },
    
    // 组件的位置和大小
    getComponentStyle(component) {
      return {
        position: 'absolute',
        left: `${component.x}px`,
        top: `${component.y}px`,
        width: `${component.width}px`,
        height: `${component.height}px`
      }
    },
    
    // 打开属性弹窗
    editComponentProps(component, parent = null) {
      this.activeComponent = component
      this.activeParent = parent
      this.tempProps = JSON.parse(JSON.stringify(component.props))
      this.showPropDialog = true
    },
    
    // 属性弹窗里要显示的内容
    getComponentProps(component) {
      if (!component) return {}
      const config = componentConfig[component.type]
      const props = {}
      
      Object.entries(config.props).forEach(([key, prop]) => {
        props[key] = {
          type: prop.type.name,
          value: this.tempProps[key],
          binding: component.bindings?.[key]?.path || ''
        }
      })
      
      return props
    },
    
    // 父组件里能绑定的数据
    getAvailableDataPaths(parent) {
      if (!parent || !parent.props.data) return []
      const paths = []
      
      const traverse = (obj, path = '') => {
        Object.keys(obj).forEach(key => {
          const currentPath = path ? `${path}.${key}` : key
          paths.push(currentPath)
          if (obj[key] && typeof obj[key] === 'object') {
            traverse(obj[key], currentPath)
          }
        })
      }
      
      try {
        const data = typeof parent.props.data === 'string' 
          ? JSON.parse(parent.props.data)
          : parent.props.data
        traverse(data)
      } catch (e) {
        console.error('Failed to parse parent data:', e)
      }
      
      return paths
    },
    
    // 保存属性
    savePropChanges() {
      if (!this.activeComponent) return
      
      Object.entries(this.getComponentProps(this.activeComponent)).forEach(([key, prop]) => {
        if (key === 'dataSource' && prop.binding) {
          this.activeComponent.bindings = createBinding(
            this.activeComponent,
            this.activeParent,
            prop.binding
          )
        }
        
        if (prop.type === 'Number') {
          this.activeComponent.props[key] = Number(prop.value)
        } else {
          this.activeComponent.props[key] = prop.value
        }
      })
      
      this.showPropDialog = false
      this.activeComponent = null
      this.activeParent = null
      this.tempProps = null
      this.autoSave()
    },
    
    // 子组件显示的内容
    getResolvedValue(child, parent) {
      if (!child.bindings.dataSource) return '未绑定数据'
      const value = resolveBinding(child.bindings.dataSource, parent)
      return value !== null ? JSON.stringify(value) : '无效的绑定'
    },
    
    // 存到浏览器
    saveState() {
      designerStorage.saveState({
        parents: this.parents,
        children: this.children
      })
    },
    
    // 从浏览器读出来
    loadState() {
      const state = designerStorage.loadState()
      if (state) {
        this.parents = state.parents
        this.children = state.children
      }
    },
    
    // 清空画布
    clearState() {
      designerStorage.clearState()
      this.parents = []
      this.children = []
    }
  }
}
</script>

<style scoped>
.designer-container {
  display: flex;
  height: 100vh;
}

.canvas {
  flex: 1;
  position: relative;
  background: #f5f5f5;
  border: 1px solid #ddd;
  overflow: auto;
}

.components-panel {
  width: 200px;
  padding: 16px;
  background: #fff;
  border-left: 1px solid #ddd;
}

.component-item {
  padding: 8px;
  margin-bottom: 8px;
  background: #eee;
  border: 1px solid #ddd;
  cursor: move;
  user-select: none;
}

.parent-component {
  background: #fff;
  border: 1px solid #ccc;
  border-radius: 4px;
  cursor: move;
}

.parent-header {
  padding: 8px;
  background: #f0f0f0;
  border-bottom: 1px solid #ddd;
  display: flex;
  justify-content: space-between;
  align-items: center;
  user-select: none;
}

.children-container {
  position: relative;
  min-height: 100px;
  padding: 8px;
}

.child-component {
  background: #e6f7ff;
  border: 1px solid #91d5ff;
  border-radius: 2px;
  cursor: move;
}

.child-header {
  padding: 8px;
  background: rgba(0, 0, 0, 0.02);
  border-bottom: 1px solid #91d5ff;
  display: flex;
  justify-content: space-between;
  align-items: center;
  user-select: none;
}

.child-content {
  padding: 8px;
}

.binding-indicator {
  font-size: 12px;
  color: #1890ff;
  background: rgba(24, 144, 255, 0.1);
  padding: 2px 6px;
  border-radius: 10px;
}

.prop-dialog {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;
}

.dialog-content {
  background: #fff;
  padding: 20px;
  border-radius: 4px;
  min-width: 400px;
}

.dialog-content h3 {
  margin-top: 0;
  margin-bottom: 16px;
}

.dialog-content label {
  display: block;
  margin-bottom: 4px;
}

.dialog-content input,
.dialog-content select,
.dialog-content textarea {
  width: 100%;
  padding: 4px 8px;
  margin-bottom: 12px;
}

.dialog-buttons {
  margin-top: 16px;
  text-align: right;
}

.dialog-buttons button {
  margin-left: 8px;
  padding: 4px 12px;
}

.alignment-guides {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
}

.alignment-guides .horizontal {
  position: absolute;
  height: 1px;
  background: #1890ff;
}

.alignment-guides .vertical {
  position: absolute;
  width: 1px;
  background: #1890ff;
}
</style> 