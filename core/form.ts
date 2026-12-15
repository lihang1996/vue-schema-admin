/**
 * 表单草稿（technical-design §8.2、§8.3）：初始化、联动清空、全量校验、生成提交值、版本冲突重建。
 *
 * 值的含义：
 * - undefined：未提供，不提交（未修改的字段省略）；
 * - null：显式清空，须字段允许；
 * - 0、false、''、[]：都是合法数据，各自保持原样。
 */
import { checkValue, type RuleError } from './rules'
import type { EnumOption, FormPlan, FormPlanItem } from './types'

export type Draft = Record<string, unknown>
export type Values = Readonly<Record<string, unknown>>

const INVALID = Symbol.for('vsa.invalid-input')

/** 控件无法解析的输入（例如金额超精度、整数里有字母）：保留原文与原因，提交前报错，不截断、不猜测。 */
export interface InvalidInput {
  readonly [INVALID]: true
  /** 用户输入的原文，控件据此回显。 */
  readonly text: string
  readonly message: string
}

export function invalidInput(text: string, message: string): InvalidInput {
  return Object.freeze({ [INVALID]: true as const, text, message })
}

export function isInvalidInput(value: unknown): value is InvalidInput {
  return typeof value === 'object' && value !== null && INVALID in value
}

function clone(value: unknown): unknown {
  return Array.isArray(value) ? [...(value as unknown[])] : value
}

/** 值相等：基本类型严格相等，数组逐项相等（有序）。undefined 与 null 不相等。 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => Object.is(item, b[i]))
  return Object.is(a, b)
}

/**
 * 建立草稿。新增取默认值；编辑以服务端记录为基准，草稿是它的独立副本。
 *
 * @example
 * initDraft(resource.scenes.create) // { name: undefined, status: 'draft', ... }
 * initDraft(resource.scenes.edit, record) // 与 record 相同的值，数组为副本
 */
export function initDraft(plan: FormPlan, base?: Values | null): Draft {
  const draft: Draft = {}
  for (const item of plan.fields) {
    draft[item.id] = clone(base ? base[item.id] : item.default)
  }
  return draft
}

/** 依赖 id 的字段（含间接依赖），按计划顺序。依赖字段变化时它们被清空。 */
export function dependentsOf(plan: FormPlan, id: string): string[] {
  const result: string[] = []
  const queue = [id]
  while (queue.length > 0) {
    const current = queue.shift()
    for (const item of plan.fields) {
      if (item.dependsOn.includes(current ?? '') && !result.includes(item.id) && item.id !== id) {
        result.push(item.id)
        queue.push(item.id)
      }
    }
  }
  return result
}

/** 清空后的值：多选为空数组，其余为 null。 */
export function clearedValue(item: FormPlanItem): unknown {
  return item.field.kind === 'enum' && item.field.multiple === true ? [] : null
}

/**
 * 写入一个字段并清空依赖它的字段（省份改变先清空城市）。返回新草稿与被清空的字段。
 */
export function setField(plan: FormPlan, draft: Draft, id: string, value: unknown): { draft: Draft; cleared: string[] } {
  const next: Draft = { ...draft, [id]: value }
  if (sameValue(draft[id], value)) return { draft: next, cleared: [] }
  const cleared: string[] = []
  for (const dep of dependentsOf(plan, id)) {
    const item = plan.fields.find((field) => field.id === dep)
    if (!item || item.mode !== 'editable') continue
    const empty = clearedValue(item)
    if (!sameValue(next[dep], empty) && next[dep] !== undefined) cleared.push(dep)
    next[dep] = next[dep] === undefined ? undefined : empty
  }
  return { draft: next, cleared }
}

/**
 * 全量校验：每个可编辑字段都校验，不因第一个错误停止（F02、ui-design §8 第 4 条）。
 * choices 为远程候选字段当前加载到的选项。
 */
export function validateDraft(
  plan: FormPlan,
  draft: Values,
  choices: Readonly<Record<string, readonly EnumOption[]>> = {},
): Record<string, RuleError> {
  const errors: Record<string, RuleError> = {}
  for (const item of plan.fields) {
    if (item.mode !== 'editable') continue
    const value = draft[item.id]
    if (isInvalidInput(value)) {
      errors[item.id] = { code: 'type', message: value.message }
      continue
    }
    const error = checkValue(item.field, value, { required: item.required, choices: choices[item.id] })
    if (error) errors[item.id] = error
  }
  return errors
}

/** 相对基准有变化的可写字段，按计划顺序。 */
export function changedFields(plan: FormPlan, base: Values, draft: Values): string[] {
  const writable = new Set(plan.writable)
  return plan.fields.filter((item) => writable.has(item.id) && !sameValue(draft[item.id], base[item.id])).map((item) => item.id)
}

/**
 * 更新只发相对基准变化的可写字段；无变化返回空对象，调用方据此不发请求。
 *
 * @example
 * buildPatch(plan, { price: 4990, stock: 0 }, { price: 5990, stock: 0 }) // { price: 5990 }
 */
export function buildPatch(plan: FormPlan, base: Values, draft: Values): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  for (const id of changedFields(plan, base, draft)) patch[id] = clone(draft[id])
  return patch
}

/** 新建只发可写字段，未提供（undefined）的省略；0、false、''、[]、null 原样提交。 */
export function buildCreate(plan: FormPlan, draft: Values): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const id of plan.writable) {
    if (draft[id] !== undefined) values[id] = clone(draft[id])
  }
  return values
}

export interface ConflictRow {
  readonly id: string
  readonly label: string
  /** 打开编辑时的值。 */
  readonly original: unknown
  /** 服务端最新值。 */
  readonly latest: unknown
  /** 我的草稿值。 */
  readonly mine: unknown
}

/**
 * 版本冲突（F04）：列出我改过、而服务端也改过的字段；草稿保留。
 */
export function conflictRows(plan: FormPlan, base: Values, draft: Values, latest: Values): ConflictRow[] {
  return changedFields(plan, base, draft)
    .filter((id) => !sameValue(latest[id], base[id]))
    .map((id) => {
      const item = plan.fields.find((field) => field.id === id)
      return { id, label: item?.label ?? id, original: base[id], latest: latest[id], mine: draft[id] }
    })
}

/**
 * 以服务端最新记录为新基准重建草稿：我改过的字段保留我的值，其余取最新值。
 * 之后按新版本保存（「基于版本 N 保存」）。
 */
export function rebaseDraft(plan: FormPlan, base: Values, draft: Values, latest: Values): Draft {
  const mine = new Set(changedFields(plan, base, draft))
  const next: Draft = {}
  for (const item of plan.fields) next[item.id] = clone(mine.has(item.id) ? draft[item.id] : latest[item.id])
  return next
}
