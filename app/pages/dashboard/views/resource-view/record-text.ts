import type { CompiledResource, FieldDef } from '../../../../../core/types'

/** 列表、详情与抽屉用来称呼一条记录的字段：第一个不是主键的文本字段。 */
export function titleFieldOf(resource: CompiledResource): FieldDef | undefined {
  return resource.fields.find((f) => f.kind === 'text' && f.id !== resource.identity)
}

/** 记录的称呼：标题字段的值；没有或为空时退回主键。 */
export function recordTitle(resource: CompiledResource, record: Readonly<Record<string, unknown>> | null | undefined, fallback: string, hidden: readonly string[]): string {
  const field = titleFieldOf(resource)
  const name = field && !hidden.includes(field.id) && record ? record[field.id] : undefined
  return typeof name === 'string' && name !== '' ? name : fallback
}

/** 抽屉与详情标题上方的一行：编号 · 版本 N；新建时没有。 */
export function recordEyebrow(id: string | null, version: string | null): string | null {
  return id === null ? null : [id, version !== null ? `版本 ${version}` : null].filter(Boolean).join(' · ')
}
