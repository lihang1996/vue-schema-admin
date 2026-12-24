// 页面设计器：把画布内容存到浏览器里
export class DesignerStorage {
  constructor(storageKey = 'designer_state') {
    this.storageKey = storageKey
  }

  // 保存整个设计器状态
  saveState(state) {
    try {
      const serializedState = JSON.stringify({
        parents: state.parents,
        children: state.children,
        timestamp: Date.now()
      })
      localStorage.setItem(this.storageKey, serializedState)
      return true
    } catch (e) {
      console.error('Failed to save designer state:', e)
      return false
    }
  }

  // 加载设计器状态
  loadState() {
    try {
      const serializedState = localStorage.getItem(this.storageKey)
      if (!serializedState) return null

      const state = JSON.parse(serializedState)
      return {
        parents: state.parents || [],
        children: state.children || [],
        timestamp: state.timestamp
      }
    } catch (e) {
      console.error('Failed to load designer state:', e)
      return null
    }
  }

  // 清除存储的状态
  clearState() {
    try {
      localStorage.removeItem(this.storageKey)
      return true
    } catch (e) {
      console.error('Failed to clear designer state:', e)
      return false
    }
  }

  // 自动保存，停下操作一会儿后才真正保存
  createAutoSave(callback, delay = 1000) {
    let timeoutId = null
    
    return (...args) => {
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      
      timeoutId = setTimeout(() => {
        callback(...args)
        timeoutId = null
      }, delay)
    }
  }
}

// 创建默认存储实例
export const designerStorage = new DesignerStorage() 