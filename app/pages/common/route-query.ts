import type { LocationQuery } from 'vue-router'

/**
 * 从路由查询串读取页码。非法值（0、负数、小数、非数字、重复参数）一律回到第 1 页，
 * 这样分享出去的链接被改坏时仍能打开列表。
 *
 * @example
 * readPage({ page: '3' }) // 3
 * readPage({ page: 'abc' }) // 1
 */
export function readPage(query: LocationQuery): number {
  const raw = query['page']
  if (typeof raw !== 'string' || !/^[1-9]\d{0,5}$/.test(raw)) return 1
  return Number(raw)
}
