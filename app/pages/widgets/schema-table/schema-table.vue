<script setup lang="ts">
import { computed } from 'vue'
import { ElTable, ElTableColumn } from 'element-plus'
import 'element-plus/es/components/table/style/css'
import 'element-plus/es/components/table-column/style/css'
import { formatCell, type FormatContext } from '../../../../core/format'
import type { CompiledColumn } from '../../../../core/types'

/**
 * 列表表格：只按编译后的列渲染，不认识具体业务字段。
 * 加载中用同一组列渲染骨架行，保证骨架与真实列宽一致（ui-design.md §8 第 1 条）。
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
  }>(),
  { loading: false, skeletonRows: 8 },
)

const NUMERIC = new Set(['id', 'integer', 'money', 'datetime'])
const SKELETON = Symbol('skeleton')

type Row = Record<string | symbol, unknown>

const data = computed<Row[]>(() =>
  props.loading ? Array.from({ length: props.skeletonRows }, (_, i) => ({ [SKELETON]: true, __key: `s${i}` })) : (props.rows as Row[]),
)

function rowKey(row: Row): string {
  const key = row[SKELETON] ? row['__key'] : row[props.identity]
  return String(key)
}

function cellOf(column: CompiledColumn, row: Row) {
  return formatCell(column.field, row[column.id], props.format)
}

/**
 * 列宽按最小宽度处理：容器更宽时各列按比例拉伸铺满卡片，更窄时在容器内横向滚动。首列固定在左侧。
 * 只传有值的属性（exactOptionalPropertyTypes 下不能显式传 undefined）。
 */
function sizing(column: CompiledColumn, index: number): Record<string, string | number> {
  const attrs: Record<string, string | number> = { 'min-width': column.width ?? 120 }
  if (index === 0) attrs['fixed'] = 'left'
  return attrs
}

/** 骨架条宽度按列序变化，看起来像真实文字而不是整齐的色块。 */
function skeletonWidth(index: number, rowIndex: number): string {
  return `${45 + ((index * 17 + rowIndex * 11) % 40)}%`
}
</script>

<template>
  <div class="vsa-table" :aria-busy="props.loading">
    <ElTable :data="data" :row-key="rowKey" :aria-label="props.caption" table-layout="fixed" :border="false" style="width: 100%">
      <ElTableColumn
        v-for="(column, index) in props.columns"
        :key="column.id"
        :prop="column.id"
        :label="column.label"
        :align="column.align"
        :header-align="column.align"
        v-bind="sizing(column, index)"
      >
        <template #default="{ row, $index }">
          <span
            v-if="(row as Row)[SKELETON]"
            class="vsa-table__skeleton"
            :style="{ width: skeletonWidth(index, $index) }"
            aria-hidden="true"
          />
          <template v-else>
            <template v-for="cell in [cellOf(column, row as Row)]" :key="`${column.id}:${cell.text}`">
              <span
                v-if="cell.tone && column.field.kind === 'enum'"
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
</style>
