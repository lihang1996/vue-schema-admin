import type { FieldDef, ProjectDef, ResourceDef, ViewDef } from './types'

/** 推断出的字段对象不能带该 kind 不认识的键（泛型推断不做多余属性检查，这里补上）。 */
type StrictField<T> = T extends { readonly kind: infer K }
  ? T & { readonly [P in Exclude<keyof T, keyof Extract<FieldDef, { readonly kind: K }>>]: never }
  : T

type StrictFields<F extends readonly FieldDef[]> = { readonly [I in keyof F]: StrictField<F[I]> }

/**
 * 声明一个资源。只做类型收窄与浅冻结，不做校验；校验统一由 compileModel 完成，
 * 这样浏览器与 `vsa check` 得到同一份诊断。
 *
 * `const F` 让字段 id 推断为字面量，于是 identity 写错、字段带了未知键都会在编译期报错。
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
export function defineResource<const F extends readonly FieldDef[]>(def: ResourceDef<F> & { readonly fields: StrictFields<F> }): ResourceDef<F> {
  return Object.freeze({ ...def })
}

/**
 * 声明一个视图（model/<资源>/view/<名称>.ts）。只做类型收窄与浅冻结，引用由 compileModel 检查。
 *
 * @example
 * export default defineView({
 *   id: 'stock-check',
 *   label: '库存巡检',
 *   columns: ['name', { id: 'stock', width: 160 }, 'status'],
 *   actions: ['adjustStock'],
 * })
 */
export function defineView(def: ViewDef): ViewDef {
  return Object.freeze({ ...def })
}

/**
 * 声明一个项目覆盖（model/<资源>/project/<项目>.ts）。按稳定 id 合并到基础资源，移除与移动必须显式声明。
 *
 * @example
 * export default defineProject({
 *   fields: [{ id: 'price', label: '销售价' }, { id: 'channel', kind: 'text', label: '渠道' }],
 *   remove: { fields: ['category'] },
 *   move: [{ field: 'stock', after: 'name' }],
 * })
 */
export function defineProject(def: ProjectDef): ProjectDef {
  return Object.freeze({ ...def })
}
