/**
 * 嵌入模式的路由历史（T4.5、N06）：同一页面有多个实例时，每个实例把自己的路由位置存进
 * 地址栏参数 vsa.<键>，而不是独占地址路径。浏览器前进后退时，各实例只读取自己的参数恢复，
 * 同名筛选互不干扰；其余参数（宿主的、其他实例的）原样保留。
 */
import type { Router, RouterHistory } from 'vue-router'

function paramName(key: string): string {
  return `vsa.${key}`
}

function readParam(key: string): string {
  return new URL(window.location.href).searchParams.get(paramName(key)) ?? '/'
}

function urlWith(key: string, location: string): string {
  const url = new URL(window.location.href)
  if (location === '/' || location === '') url.searchParams.delete(paramName(key))
  else url.searchParams.set(paramName(key), location)
  return `${url.pathname}${url.search}${url.hash}`
}

export interface QueryParamHistory extends RouterHistory {
  /** 路由创建后接上：浏览器前进后退时让该路由恢复到自己的位置。 */
  attach(router: Router): void
}

/**
 * @example
 * const history = createQueryParamHistory('left')
 * const router = createRouter({ history, routes })
 * history.attach(router)
 */
export function createQueryParamHistory(key: string): QueryParamHistory {
  let location = readParam(key)
  let router: Router | null = null
  const hostPath = window.location.pathname + window.location.hash
  const onPop = () => {
    // 宿主路由离开由宿主守卫确认，避免同一次浏览器后退询问两次。
    if (window.location.pathname + window.location.hash !== hostPath) return
    const next = readParam(key)
    if (next === location || !router) return
    const previous = location
    location = next
    void router.replace(next).then((failure) => {
      if (failure && location === next && readParam(key) === next) write(previous, 'replace')
    })
  }
  window.addEventListener('popstate', onPop)

  const write = (to: string, mode: 'push' | 'replace') => {
    const changed = to !== location
    location = to
    const url = urlWith(key, to)
    // 保留浏览器历史条目上的已有状态（宿主或其他实例写入的）。
    const state: unknown = window.history.state
    if (mode === 'push' && changed) window.history.pushState(state, '', url)
    else window.history.replaceState(state, '', url)
  }

  return {
    base: '',
    get location() {
      return location
    },
    get state() {
      return {}
    },
    push: (to) => write(to, 'push'),
    replace: (to) => write(to, 'replace'),
    go: (delta) => window.history.go(delta),
    // 前进后退由 onPop 直接驱动路由，不经过监听回调。
    listen: () => () => undefined,
    createHref: (to) => urlWith(key, to),
    destroy: () => window.removeEventListener('popstate', onPop),
    attach(r) {
      router = r
    },
  }
}
