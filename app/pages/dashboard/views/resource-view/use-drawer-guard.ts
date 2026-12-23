import { watch, type Ref, type ShallowRef } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import type { SessionStore } from '../../../store/session'
import type EditDrawer from './edit-drawer.vue'
import type { EditTarget } from './edit-drawer.vue'

/**
 * 编辑抽屉的离开保护：有未保存的更改时先确认，用户取消则留在原地、草稿保留。
 * - 离开路由或改地址：由路由守卫询问（ui-design §8）。
 * - 切换工作区：身份一变弹层就会被关闭，所以由会话的离开守卫在切换之前询问（technical-design §5.5 第 1 步）。
 */
export function useDrawerGuard(session: SessionStore, drawer: Ref<InstanceType<typeof EditDrawer> | null>, target: ShallowRef<EditTarget | null>): void {
  const confirmClose = async (): Promise<boolean> => {
    if (!target.value || !drawer.value) return true
    return drawer.value.requestClose()
  }
  onBeforeRouteLeave(confirmClose)
  onBeforeRouteUpdate(confirmClose)
  watch(
    target,
    (current, _previous, onCleanup) => {
      if (!current) return
      const off = session.guard(confirmClose)
      onCleanup(off)
    },
    { flush: 'sync' },
  )
}
