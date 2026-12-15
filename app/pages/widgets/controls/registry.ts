/**
 * 控件注册表：内置控件按 ControlKey 分配；业务在 createAdminApp({ controls }) 中注册自定义控件，
 * 也可以用同名键替换内置控件（例如换成宿主自己的日期选择器）。
 */
import type { Component } from 'vue'
import type { ControlKey } from '../../../../core/types'
import DatetimeControl from './datetime-control.vue'
import MultiControl from './multi-control.vue'
import NumberControl from './number-control.vue'
import RangeControl from './range-control.vue'
import SelectControl from './select-control.vue'
import SwitchControl from './switch-control.vue'
import TextControl from './text-control.vue'

export const BUILTIN_CONTROLS: Readonly<Record<ControlKey, Component>> = {
  text: TextControl,
  integer: NumberControl,
  money: NumberControl,
  select: SelectControl,
  'multi-select': MultiControl,
  switch: SwitchControl,
  datetime: DatetimeControl,
  range: RangeControl,
}

export interface ControlRegistry {
  resolve(key: string): Component | null
  has(key: string): boolean
}

const KEY = /^[a-z][a-z0-9-]*$/

export function createControlRegistry(custom: Readonly<Record<string, Component>> = {}): ControlRegistry {
  for (const key of Object.keys(custom)) {
    if (!KEY.test(key)) throw new Error(`[vsa] controls 的键 "${key}" 不合法：以小写字母开头，只含小写字母、数字与连字符`)
  }
  const map = new Map<string, Component>([...Object.entries(BUILTIN_CONTROLS), ...Object.entries(custom)])
  return {
    resolve: (key) => map.get(key) ?? null,
    has: (key) => map.has(key),
  }
}
