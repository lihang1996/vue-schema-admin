/**
 * 查询层的 Vue 接法：键或启用条件变化时换订阅，组件卸载时退订（在途请求随之取消）。
 */
import { onScopeDispose, shallowRef, watch, type ShallowRef } from 'vue'
import { hashKey, type QueryClient, type QueryFn, type QueryKey, type QueryObserver, type QueryState } from './query'

export interface UseQuery<T> {
  readonly state: ShallowRef<QueryState<T>>
  refetch(): Promise<void>
}

const IDLE: QueryState<never> = { status: 'idle', data: undefined, error: undefined, fetching: false, updatedAt: null, stale: false }

/**
 * @example
 * const list = useQuery(client, () => [...session.partition(), 'product', 'list', { page: page.value }], ({ signal }) => provider.list(q, ctx(signal)), () => session.active)
 */
export function useQuery<T>(client: QueryClient, key: () => QueryKey, fn: QueryFn<T>, enabled: () => boolean, options: { staleTime?: number } = {}): UseQuery<T> {
  const state = shallowRef<QueryState<T>>(IDLE)
  let observer: QueryObserver<T> | null = null

  watch(
    () => [key(), enabled()] as const,
    ([nextKey, on], previous) => {
      const sameKey = previous !== undefined && hashKey(previous[0]) === hashKey(nextKey)
      if (observer && sameKey) {
        observer.setEnabled(on)
        return
      }
      observer?.unsubscribe()
      observer = client.observe(nextKey, fn, (next) => (state.value = next), { enabled: on, ...options })
      state.value = observer.state
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    observer?.unsubscribe()
    observer = null
  })

  return {
    state,
    refetch: () => observer?.refetch() ?? Promise.resolve(),
  }
}
