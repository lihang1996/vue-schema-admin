<script setup lang="ts">
import { computed } from 'vue'
import { ElTable, ElTableColumn } from 'element-plus'
// 只引入表格与滚动条自身的样式，不经 element-plus/es/components/*/style 引入 base：
// base 会在宿主的 :root 上写 color-scheme 与全局变量（N04）。所需基础变量在 assets/base.css 的 .vsa-app 上补齐。
import 'element-plus/theme-chalk/el-scrollbar.css'
import 'element-plus/theme-chalk/el-table.css'
import { formatCell, type FormatContext } from '../../../../core/format'
import type { SortSpec } from '../../../../core/query'
import type { CompiledColumn } from '../../../../core/types'

/**
 * 列表表格：只按编译后的列渲染，不认识具体业务字段。
 * - 加载中用同一组列渲染骨架行，骨架与真实列宽一致（ui-design.md §8 第 1 条）；
 * - 排序只对可排序列开放，点击表头在 升序 → 降序 → 不排序 之间切换；
 * - 选择只针对本页（批量操作默认只作用于本页选中 ID）；
 * - 窄屏（compact）改为卡片列表，保留标题、编号与前几列关键值（ui-design.md §9）。
 * 行内动作通过 #actions 具名插槽提供，插槽只拿到只读的行与主键。
 */
const props = withDefaults(
  defineProps<{
    columns: readonly CompiledColumn[]
    rows: readonly Record<string, unknown>[]
    identity: string
    format: FormatContext
    loading?: boolean
    skeletonRows?: number
    caption: string
    sort?: readonly SortSpec[]
    /** 显示勾选列。 */
    selectable?: boolean
    selected?: readonly string[]
    /** 首列可点击打开记录。 */
    openable?: boolean
    /** 正在处理的行：整行降低不透明度并标记忙碌。 */
    busyIds?: readonly string[]
    compact?: boolean
    /** 操作列宽度：按行内动作的文字算出，动作不折行。 */
    actionsWidth?: number
  }>(),
  { loading: false, skeletonRows: 8, sort: () => [], selectable: false, selected: () => [], openable: false, busyIds: () => [], compact: false, actionsWidth: 140 },
)
const emit = defineEmits<{
  sort: [sort: SortSpec[]]
  select: [ids: string[]]
  open: [id: string]
}>()
const slots = defineSlots<{ actions?(props: { row: Readonly<Record<string, unknown>>; id: string }): unknown }>()

const NUMERIC = new Set(['id', 'integer', 'money', 'datetime'])
const SKELETON = Symbol('skeleton')

type Row = Record<string | symbol, unknown>

const data = computed<Row[]>(() =>
  props.loading ? Array.from({ length: props.skeletonRows }, (_, i) => ({ [SKELETON]: true, __key: `s${i}` })) : (props.rows as Row[]),
)
const ids = computed(() => props.rows.map((row) => String(row[props.identity])))
const allSelected = computed(() => ids.value.length > 0 && ids.value.every((id) => props.selected.includes(id)))
const someSelected = computed(() => !allSelected.value && ids.value.some((id) => props.selected.includes(id)))

/** 卡片：标题用首个非主键文本列，其余取前三列。 */
const titleColumn = computed(() => props.columns.find((c) => c.id !== props.identity && c.field.kind === 'text') ?? props.columns[0])
const cardColumns = computed(() => props.columns.filter((c) => c.id !== props.identity && c !== titleColumn.value).slice(0, 3))

function idOf(row: Row): string {
  return String(row[props.identity])
}

function rowKey(row: Row): string {
  const key = row[SKELETON] ? row['__key'] : row[props.identity]
  return String(key)
}

function rowClass({ row }: { row: Row }): string {
  if (row[SKELETON]) return ''
  const id = idOf(row)
  return [props.selected.includes(id) ? 'is-selected' : '', props.busyIds.includes(id) ? 'is-busy' : ''].filter(Boolean).join(' ')
}

function cellOf(column: CompiledColumn, row: Row) {
  return formatCell(column.field, row[column.id], props.format)
}

function sizing(column: CompiledColumn, index: number): Record<string, string | number> {
  const attrs: Record<string, string | number> = { 'min-width': column.width ?? 120 }
  if (index === 0 && !props.selectable) attrs['fixed'] = 'left'
  return attrs
}

function skeletonWidth(index: number, rowIndex: number): string {
  return `${45 + ((index * 17 + rowIndex * 11) % 40)}%`
}

function direction(column: CompiledColumn): 'asc' | 'desc' | null {
  return props.sort.find((s) => s.field === column.id)?.dir ?? null
}

function toggleSort(column: CompiledColumn): void {
  const current = direction(column)
  const next: 'asc' | 'desc' | null = current === null ? 'asc' : current === 'asc' ? 'desc' : null
  emit('sort', next === null ? [] : [{ field: column.id, dir: next }])
}

function sortLabel(column: CompiledColumn): string {
  const dir = direction(column)
  return `${column.label}，${dir === 'asc' ? '升序排列，点击改为降序' : dir === 'desc' ? '降序排列，点击取消排序' : '未排序，点击升序排列'}`
}

function toggleRow(id: string, on: boolean): void {
  emit('select', on ? [...props.selected.filter((x) => x !== id), id] : props.selected.filter((x) => x !== id))
}

function toggleAll(on: boolean): void {
  emit('select', on ? [...ids.value] : [])
}
</script>

<template>
  <div class="vsa-table" :class="{ 'is-compact': props.compact }" :aria-busy="props.loading">
    <ul v-if="props.compact" class="vsa-cards" :aria-label="props.caption">
      <template v-if="props.loading">
        <li v-for="n in Math.min(props.skeletonRows, 4)" :key="`s${n}`" class="vsa-card" aria-hidden="true">
          <span class="vsa-table__skeleton" style="width: 60%" />
          <span class="vsa-table__skeleton" style="width: 30%" />
        </li>
      </template>
      <li v-for="row in props.rows" v-else :key="idOf(row)" class="vsa-card" :class="{ 'is-selected': props.selected.includes(idOf(row)), 'is-busy': props.busyIds.includes(idOf(row)) }">
        <div class="vsa-card__head">
          <label v-if="props.selectable" class="vsa-card__check">
            <input type="checkbox" :checked="props.selected.includes(idOf(row))" :aria-label="`选择 ${idOf(row)}`" @change="toggleRow(idOf(row), ($event.target as HTMLInputElement).checked)" />
          </label>
          <div class="vsa-card__titles">
            <button v-if="props.openable && titleColumn" type="button" class="vsa-card__title vsa-table__open" @click="emit('open', idOf(row))">{{ cellOf(titleColumn, row).text }}</button>
            <span v-else-if="titleColumn" class="vsa-card__title">{{ cellOf(titleColumn, row).text }}</span>
            <span class="vsa-card__id vsa-num">{{ idOf(row) }}</span>
          </div>
        </div>
        <dl class="vsa-card__fields">
          <div v-for="column in cardColumns" :key="column.id" class="vsa-card__field">
            <dt>{{ column.label }}</dt>
            <dd :class="{ 'vsa-num': NUMERIC.has(column.field.kind), 'is-empty': cellOf(column, row).empty }">
              <span v-if="cellOf(column, row).tone && column.field.kind === 'enum'" class="vsa-tag" :class="cellOf(column, row).tone !== 'neutral' ? `vsa-tag--${cellOf(column, row).tone}` : undefined">{{ cellOf(column, row).text }}</span>
              <template v-else>{{ cellOf(column, row).text }}</template>
            </dd>
          </div>
        </dl>
        <div v-if="slots.actions" class="vsa-card__actions">
          <slot :id="idOf(row)" name="actions" :row="row" />
        </div>
      </li>
    </ul>

    <ElTable v-else :data="data" :row-key="rowKey" :row-class-name="rowClass" :aria-label="props.caption" table-layout="fixed" :border="false" style="width: 100%">
      <ElTableColumn v-if="props.selectable" :width="52" fixed="left" class-name="vsa-table__check">
        <template #header>
          <input
            type="checkbox"
            :checked="allSelected"
            :indeterminate="someSelected"
            :disabled="props.loading || props.rows.length === 0"
            aria-label="选择本页全部"
            @change="toggleAll(($event.target as HTMLInputElement).checked)"
          />
        </template>
        <template #default="{ row }">
          <input
            v-if="!(row as Row)[SKELETON]"
            type="checkbox"
            :checked="props.selected.includes(idOf(row as Row))"
            :aria-label="`选择 ${idOf(row as Row)}`"
            @change="toggleRow(idOf(row as Row), ($event.target as HTMLInputElement).checked)"
          />
        </template>
      </ElTableColumn>
      <ElTableColumn
        v-for="(column, index) in props.columns"
        :key="column.id"
        :prop="column.id"
        :label="column.label"
        :align="column.align"
        :header-align="column.align"
        v-bind="sizing(column, index)"
      >
        <template #header>
          <button v-if="column.sortable" type="button" class="vsa-table__sort" :class="{ 'is-active': direction(column) }" :aria-label="sortLabel(column)" @click="toggleSort(column)">
            {{ column.label }}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
              <path v-if="direction(column) !== 'desc'" d="m7 14 5-5 5 5" :opacity="direction(column) === 'asc' ? 1 : 0.35" />
              <path v-if="direction(column) !== 'asc'" d="m7 10 5 5 5-5" :opacity="direction(column) === 'desc' ? 1 : 0.35" />
            </svg>
          </button>
          <template v-else>{{ column.label }}</template>
        </template>
        <template #default="{ row, $index }">
          <span
            v-if="(row as Row)[SKELETON]"
            class="vsa-table__skeleton"
            :style="{ width: skeletonWidth(index, $index) }"
            aria-hidden="true"
          />
          <template v-else>
            <template v-for="cell in [cellOf(column, row as Row)]" :key="`${column.id}:${cell.text}`">
              <button v-if="props.openable && column === titleColumn" type="button" class="vsa-table__open" :title="cell.text" @click="emit('open', idOf(row as Row))">{{ cell.text }}</button>
              <span
                v-else-if="cell.tone && column.field.kind === 'enum'"
                class="vsa-tag"
                :class="cell.tone !== 'neutral' ? `vsa-tag--${cell.tone}` : undefined"
              >{{ cell.text }}</span>
              <span
                v-else
                class="vsa-table__cell"
                :class="{
                  'vsa-num': NUMERIC.has(column.field.kind),
                  'is-empty': cell.empty,
                  'is-invalid': cell.invalid,
                }"
                :title="cell.text"
              >{{ cell.text }}</span>
            </template>
          </template>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="slots.actions" label="操作" :width="props.actionsWidth" fixed="right" align="right" header-align="right">
        <template #default="{ row }">
          <div v-if="!(row as Row)[SKELETON]" class="vsa-table__actions">
            <slot :id="idOf(row as Row)" name="actions" :row="row as Record<string, unknown>" />
          </div>
        </template>
      </ElTableColumn>
    </ElTable>
  </div>
</template>

<style scoped>
.vsa-table {
  background: var(--vsa-surface);
  border-radius: var(--vsa-radius-card);
  overflow: hidden;
}

.vsa-table :deep(.el-table) {
  --el-table-border-color: var(--vsa-sunken);
  --el-table-border: 1px solid var(--vsa-sunken);
  --el-table-text-color: var(--vsa-text);
  --el-table-header-text-color: var(--vsa-text-2);
  --el-table-header-bg-color: var(--vsa-surface);
  --el-table-bg-color: var(--vsa-surface);
  --el-table-tr-bg-color: var(--vsa-surface);
  --el-table-row-hover-bg-color: var(--vsa-bg);
  --el-table-current-row-bg-color: var(--vsa-row-selected);
  --el-table-fixed-box-shadow: 6px 0 10px -8px rgba(34, 32, 28, 0.18);

  font-size: 13px;
}

.vsa-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.vsa-table :deep(.el-table th.el-table__cell) {
  height: 44px;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  border-bottom: 1px solid var(--vsa-divider);
}

.vsa-table :deep(.el-table td.el-table__cell) {
  height: var(--vsa-row-standard);
  padding: 0;
}

.vsa-table :deep(.el-table .cell) {
  padding: 0 16px;
  line-height: 1.4;
}

.vsa-table :deep(.el-table__body tr:last-child td.el-table__cell) {
  border-bottom: 0;
}

.vsa-table__cell {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsa-table__cell.is-empty {
  color: var(--vsa-text-2);
}

.vsa-table__cell.is-invalid {
  color: var(--vsa-danger);
}

.vsa-table__skeleton {
  display: inline-block;
  height: 10px;
  border-radius: 5px;
  background: linear-gradient(90deg, var(--vsa-sunken) 0%, color-mix(in srgb, var(--vsa-sunken) 50%, var(--vsa-surface)) 50%, var(--vsa-sunken) 100%);
  background-size: 200% 100%;
  animation: vsa-shimmer 1.4s ease-in-out infinite;
  vertical-align: middle;
}

@keyframes vsa-shimmer {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: -100% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .vsa-table__skeleton {
    animation: none;
  }
}

.vsa-table :deep(tr.is-selected > td.el-table__cell) {
  background: var(--vsa-row-selected);
}

.vsa-table :deep(tr.is-busy) {
  opacity: 0.55;
}

.vsa-table :deep(.vsa-table__check .cell) {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.vsa-table input[type='checkbox'] {
  width: 16px;
  height: 16px;
  accent-color: var(--vsa-primary);
  cursor: pointer;
}

.vsa-table__sort {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.vsa-table__sort.is-active {
  color: var(--vsa-text);
  font-weight: 600;
}

.vsa-table__open {
  display: block;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--vsa-text);
  font: inherit;
  font-weight: 600;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.vsa-table__open:hover {
  color: var(--vsa-link);
}

.vsa-table__actions {
  display: inline-flex;
  flex-wrap: nowrap;
  white-space: nowrap;
  justify-content: flex-end;
  gap: 4px 12px;
}

.vsa-table.is-compact {
  background: transparent;
  overflow: visible;
}

.vsa-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.vsa-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: var(--vsa-radius-card);
  background: var(--vsa-surface);
}

.vsa-card.is-selected {
  background: var(--vsa-row-selected);
}

.vsa-card.is-busy {
  opacity: 0.55;
}

.vsa-card__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.vsa-card__check {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -12px 0 -12px -12px;
}

.vsa-card__titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.vsa-card__title {
  font-size: 15px;
  font-weight: 600;
  white-space: normal;
}

.vsa-card__id {
  font-size: 12px;
  color: var(--vsa-text-2);
}

.vsa-card__fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}

.vsa-card__field dt {
  font-size: 12px;
  color: var(--vsa-text-2);
}

.vsa-card__field dd {
  margin: 2px 0 0;
  font-size: 13px;
}

.vsa-card__field dd.is-empty {
  color: var(--vsa-text-2);
}

.vsa-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
</style>
