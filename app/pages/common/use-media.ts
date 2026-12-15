import { onScopeDispose, ref, type Ref } from 'vue'

/** 媒体查询的响应式结果；作用域销毁时移除监听。没有 matchMedia 的环境恒为 false。 */
export function useMedia(query: string): Ref<boolean> {
  const matches = ref(false)
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return matches
  const list = window.matchMedia(query)
  matches.value = list.matches
  const change = (event: MediaQueryListEvent) => (matches.value = event.matches)
  list.addEventListener('change', change)
  onScopeDispose(() => list.removeEventListener('change', change))
  return matches
}
