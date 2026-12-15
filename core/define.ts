import type { FieldDef, ResourceDef } from './types'

/**
 * 声明一个资源。只做类型收窄与浅冻结，不做校验；校验统一由 compileModel 完成，
 * 这样浏览器与 `vsa check` 得到同一份诊断。
 *
 * `const F` 让字段 id 推断为字面量，于是 identity 写错会在编译期报错。
 *
 * @example
 * export default defineResource({
 *   id: 'product',
 *   label: '商品',
 *   identity: 'id',
 *   provider: 'product',
 *   menu: { path: '/products', icon: 'box' },
 *   fields: [
 *     { id: 'id', kind: 'id', label: '编号' },
 *     { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2 },
 *   ],
 * })
 */
export function defineResource<const F extends readonly FieldDef[]>(def: ResourceDef<F>): ResourceDef<F> {
  return Object.freeze({ ...def })
}
