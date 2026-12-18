/**
 * 列表状态（technical-design §9.1、§9.2）：
 * - 视图、页码、排序、可公开的筛选在地址栏（只认白名单值），敏感筛选只在页面内存；
 * - 列表在查询层，键包含实例、工作区、会话代次、资源、视图、条件、排序、页码与游标；
 * - 翻页时同一条件下暂留旧行并标记更新中；条件、排序、身份或工作区一变就不保留旧行；
 * - 删除末页最后一行后用新总数修正页码，最多补查一次（D02）；
 * - 游标接口不虚构总页数，直接打开第 N 页时回到第 1 页（D03）。
 */
import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from 'vue-router'
import type { AccessPlan } from '../../../../../core/access'
import { decodeFilters, decodeSort, encodeFilters, encodeSort, FILTER_PARAM, SORT_PARAM, stableSort, toConditions, type SortSpec } from '../../../../../core/query'
import type { CompiledResource } from '../../../../../core/types'
import { createId, type AdminContext } from '../../../common/context'
import { hashKey } from '../../../common/query'
import { readPage } from '../../../common/route-query'
import { useQuery } from '../../../common/use-query'
import type { DataProvider, ListResult } from '../../../provider'

type Rows = ListResult<Record<string, unknown>>

const VIEW_PARAM = 'view'
const PAGE_PARAM = 'page'

function managed(key: string): boolean {
  return key === VIEW_PARAM || key === PAGE_PARAM || key === SORT_PARAM || key.startsWith(FILTER_PARAM)
}

/** 去掉本页管理的参数，保留其他参数（宿主或其他功能的）。 */
function others(query: LocationQuery): LocationQueryRaw {
  const out: LocationQueryRaw = {}
  for (const [key, value] of Object.entries(query)) if (!managed(key)) out[key] = value
  return out
}

export function useList(admin: AdminContext, resource: ComputedRef<CompiledResource>, access: ComputedRef<AccessPlan>, provider: ComputedRef<DataProvider>) {
  const route = useRoute()
  const router = useRouter()
  const session = admin.session
  const pageSize = admin.config.pageSize

  const views = computed(() => access.value.views)
  const view = computed(() => views.value.find((v) => v.id === route.query[VIEW_PARAM]) ?? views.value[0])
  const filterItems = computed(() => view.value?.filters ?? [])
  const columns = computed(() => view.value?.columns ?? [])
  const actions = computed(() => view.value?.actions ?? [])

  /** 敏感条件：不进地址栏，换资源、换身份或工作区时清空。 */
  const sensitive = shallowRef<Record<string, unknown>>({})
  const filters = computed<Record<string, unknown>>(() => {
    const out = decodeFilters(filterItems.value, route.query)
    for (const item of filterItems.value) if (item.sensitive && sensitive.value[item.id] !== undefined) out[item.id] = sensitive.value[item.id]
    return out
  })
  const sort = computed(() => decodeSort(columns.value, route.query[SORT_PARAM]))
  const page = computed(() => readPage(route.query))
  const scope = computed(() => [...session.partition(), resource.value.id] as const)
  const conditions = computed(() => toConditions(filterItems.value, filters.value, admin.config.timeZone))
  /** 同一组条件：范围、视图、条件、排序都相同。翻页不改变它。 */
  const queryId = computed(() => hashKey([...scope.value, view.value?.id ?? 'main', conditions.value, sort.value]))

  watch(
    () => [resource.value.id, session.partition()],
    () => (sensitive.value = {}),
  )

  // 游标：queryId → 第 n 页用的游标（下标 n - 1）。
  const cursors = new Map<string, (string | null)[]>()
  const cursorTick = ref(0)
  const cursorMode = ref(false)
  const cursor = computed<string | null | undefined>(() => {
    void cursorTick.value
    if (page.value === 1) return null
    return cursors.get(queryId.value)?.[page.value - 1]
  })
  const cursorMissing = computed(() => cursorMode.value && page.value > 1 && cursor.value === undefined)

  let lastRequestId = ''
  const list = useQuery<Rows>(
    admin.queries,
    () => [...scope.value, 'list', { view: view.value?.id ?? 'main', filters: conditions.value, sort: sort.value, page: page.value, pageSize, cursor: cursor.value ?? null }],
    async ({ signal }) => {
      const requestId = createId('req')
      lastRequestId = requestId
      const [, , generation] = session.partition()
      const id = queryId.value
      const at = page.value
      const next = await provider.value.list(
        { view: view.value?.id ?? 'main', page: at, pageSize, filters: conditions.value, sort: stableSort(sort.value, resource.value.identity), cursor: cursor.value ?? null },
        {
          appId: admin.appId,
          workspace: session.state.workspace?.id ?? null,
          generation,
          request: admin.request,
          locale: admin.config.locale,
          timeZone: admin.config.timeZone,
          signal,
          requestId,
        },
      )
      if (typeof next !== 'object' || next === null || !Array.isArray(next.rows) || !(next.total === null || typeof next.total === 'number')) {
        throw Object.assign(new Error(`数据提供器 ${resource.value.provider} 的 list 必须返回 { rows: [], total: 数字或 null }`), { retryable: false })
      }
      if ('next' in next) {
        cursorMode.value = true
        const list = cursors.get(id) ?? [null]
        list[at] = next.next ?? null
        cursors.set(id, list)
        cursorTick.value += 1
      }
      return next
    },
    () => session.active && access.value.visible && !cursorMissing.value,
  )

  // 同一组条件内翻页时暂留旧行；条件一变立即清空。
  const kept = shallowRef<{ id: string; data: Rows } | null>(null)
  watch(
    () => list.state.value.data,
    (data) => {
      if (data) kept.value = { id: queryId.value, data }
    },
  )
  const result = computed(() => list.state.value.data ?? (kept.value?.id === queryId.value ? kept.value.data : null))

  const rows = computed(() => result.value?.rows ?? [])
  const total = computed(() => (cursorMode.value ? null : (result.value?.total ?? null)))
  const pageCount = computed(() => (total.value === null ? null : Math.max(1, Math.ceil(total.value / pageSize))))
  const rangeStart = computed(() => (rows.value.length === 0 ? 0 : (page.value - 1) * pageSize + 1))
  const rangeEnd = computed(() => (page.value - 1) * pageSize + rows.value.length)
  const hasNext = computed(() => {
    if (cursorMode.value) return typeof result.value?.next === 'string'
    if (total.value !== null) return rangeEnd.value < total.value
    return rows.value.length === pageSize
  })

  function navigate(query: LocationQueryRaw, replace = false): void {
    void (replace ? router.replace({ query }) : router.push({ query }))
  }

  function current(): LocationQueryRaw {
    const out: LocationQueryRaw = { ...others(route.query) }
    if (route.query[VIEW_PARAM]) out[VIEW_PARAM] = route.query[VIEW_PARAM]
    return out
  }

  function filterQuery(): LocationQueryRaw {
    return encodeFilters(filterItems.value, filters.value)
  }

  function withPage(query: LocationQueryRaw, target: number): LocationQueryRaw {
    return target > 1 ? { ...query, [PAGE_PARAM]: String(target) } : query
  }

  // D03：游标接口不能直接跳到没走过的页，回到第 1 页。
  watch(cursorMissing, (missing) => {
    if (missing) navigate(withPage({ ...current(), ...filterQuery(), [SORT_PARAM]: encodeSort(sort.value) }, 1), true)
  })

  // D02：删除末页最后一行后，新总数说明这一页已不存在，修正到最后一页；每组条件与页码只修正一次。
  const corrected = new Set<string>()
  watch(result, (data) => {
    if (!data || data.total === null || cursorMode.value || data.rows.length > 0 || page.value === 1) return
    const last = Math.max(1, Math.ceil(data.total / pageSize))
    const mark = `${queryId.value}#${page.value}`
    if (page.value <= last || corrected.has(mark)) return
    corrected.add(mark)
    navigate(withPage({ ...current(), ...filterQuery(), [SORT_PARAM]: encodeSort(sort.value) }, last), true)
  })

  /** 应用筛选：回到第 1 页，保留视图与排序。 */
  function applyFilters(values: Record<string, unknown>): void {
    const secret: Record<string, unknown> = {}
    for (const item of filterItems.value) if (item.sensitive && values[item.id] !== undefined) secret[item.id] = values[item.id]
    sensitive.value = secret
    navigate({ ...current(), [SORT_PARAM]: encodeSort(sort.value), ...encodeFilters(filterItems.value, values) })
  }

  return {
    applyFilters,
    list,
    views,
    view,
    filterItems,
    columns,
    actions,
    filters,
    sort,
    page,
    pageSize,
    scope,
    queryId,
    rows,
    total,
    pageCount,
    rangeStart,
    rangeEnd,
    hasNext,
    cursorMode,
    result,
    requestId: () => lastRequestId,
    /** 重置：恢复视图默认（无条件、无排序、第 1 页）。 */
    resetFilters(): void {
      sensitive.value = {}
      navigate(current())
    },
    removeFilter(id: string): void {
      const next = { ...filters.value }
      Reflect.deleteProperty(next, id)
      applyFilters(next)
    },
    setSort(next: SortSpec[]): void {
      navigate({ ...current(), ...filterQuery(), [SORT_PARAM]: encodeSort(next) })
    },
    goTo(target: number): void {
      navigate(withPage({ ...current(), ...filterQuery(), [SORT_PARAM]: encodeSort(sort.value) }, target))
    },
    setView(id: string): void {
      sensitive.value = {}
      const main = views.value[0]?.id
      navigate({ ...others(route.query), ...(id === main ? {} : { [VIEW_PARAM]: id }) })
    },
  }
}

export type ListState = ReturnType<typeof useList>
