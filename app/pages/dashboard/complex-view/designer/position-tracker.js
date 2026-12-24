// 页面设计器：拖动组件时算位置，靠近别的组件会自动对齐

// 网格配置
const GRID_SIZE = 1 // 1像素网格
const SNAP_THRESHOLD = 5 // 5像素吸附阈值

export class PositionTracker {
  constructor() {
    this.draggedElement = null
    this.initialX = 0
    this.initialY = 0
    this.offsetX = 0
    this.offsetY = 0
  }

  // 开始拖拽
  startDrag(element, event) {
    this.draggedElement = element
    
    // 获取元素当前位置
    const style = window.getComputedStyle(element)
    this.initialX = parseInt(style.left, 10) || 0
    this.initialY = parseInt(style.top, 10) || 0
    
    // 计算鼠标点击位置相对元素的偏移
    const rect = element.getBoundingClientRect()
    this.offsetX = event.clientX - rect.left
    this.offsetY = event.clientY - rect.top
    
    // 添加拖拽事件监听
    document.addEventListener('mousemove', this.handleDrag)
    document.addEventListener('mouseup', this.stopDrag)
  }

  // 处理拖拽
  handleDrag = (event) => {
    if (!this.draggedElement) return
    
    // 计算新位置
    let newX = event.clientX - this.offsetX
    let newY = event.clientY - this.offsetY
    
    // 网格对齐
    newX = Math.round(newX / GRID_SIZE) * GRID_SIZE
    newY = Math.round(newY / GRID_SIZE) * GRID_SIZE
    
    // 获取容器边界
    const container = this.draggedElement.parentElement
    const containerRect = container.getBoundingClientRect()
    
    // 获取其他元素位置，用于吸附
    const siblings = Array.from(container.children).filter(el => el !== this.draggedElement)
    const snapPoints = this.getSnapPoints(siblings)
    
    // 处理水平吸附
    for (const point of snapPoints.horizontal) {
      if (Math.abs(newX - point) < SNAP_THRESHOLD) {
        newX = point
        break
      }
    }
    
    // 处理垂直吸附
    for (const point of snapPoints.vertical) {
      if (Math.abs(newY - point) < SNAP_THRESHOLD) {
        newY = point
        break
      }
    }
    
    // 限制在容器内
    const elementRect = this.draggedElement.getBoundingClientRect()
    newX = Math.max(0, Math.min(newX, containerRect.width - elementRect.width))
    newY = Math.max(0, Math.min(newY, containerRect.height - elementRect.height))
    
    // 更新位置
    this.draggedElement.style.left = `${newX}px`
    this.draggedElement.style.top = `${newY}px`
    
    // 触发位置更新事件
    this.draggedElement.dispatchEvent(new CustomEvent('position-update', {
      detail: { x: newX, y: newY }
    }))
  }

  // 停止拖拽
  stopDrag = () => {
    if (!this.draggedElement) return
    
    // 移除事件监听
    document.removeEventListener('mousemove', this.handleDrag)
    document.removeEventListener('mouseup', this.stopDrag)
    
    // 重置状态
    this.draggedElement = null
    this.initialX = 0
    this.initialY = 0
    this.offsetX = 0
    this.offsetY = 0
  }

  // 获取吸附点
  getSnapPoints(elements) {
    const points = {
      horizontal: new Set(),
      vertical: new Set()
    }
    
    elements.forEach(element => {
      const rect = element.getBoundingClientRect()
      
      // 添加左边界
      points.horizontal.add(rect.left)
      // 添加中心线
      points.horizontal.add(rect.left + rect.width / 2)
      // 添加右边界
      points.horizontal.add(rect.left + rect.width)
      
      // 添加上边界
      points.vertical.add(rect.top)
      // 添加中心线
      points.vertical.add(rect.top + rect.height / 2)
      // 添加下边界
      points.vertical.add(rect.top + rect.height)
    })
    
    return {
      horizontal: Array.from(points.horizontal),
      vertical: Array.from(points.vertical)
    }
  }

  // 获取元素的精确位置
  getElementPosition(element) {
    const style = window.getComputedStyle(element)
    return {
      x: parseInt(style.left, 10) || 0,
      y: parseInt(style.top, 10) || 0,
      width: parseInt(style.width, 10) || 0,
      height: parseInt(style.height, 10) || 0
    }
  }
}

// 创建默认追踪器实例
export const positionTracker = new PositionTracker() 