/**
 * 类型层面的验收：非法键、非法取值在 TypeScript 编译期报错（pnpm typecheck 执行这些 @ts-expect-error）。
 * 若某行不再报错，@ts-expect-error 本身会报“未使用”，typecheck 失败。
 */
import { describe, expect, it } from 'vitest'
import { defineProject, defineResource, defineView } from '../../core/define'

const fields = [{ id: 'id', kind: 'id', label: '编号' }] as const

describe('定义函数的编译期检查', () => {
  it('合法定义可以通过', () => {
    const def = defineResource({ id: 'a', label: 'A', identity: 'id', provider: 'a', menu: { path: '/a' }, fields })
    expect(def.identity).toBe('id')
  })

  it('非法键与取值在编译期报错', () => {
    const bad = () => [
      // @ts-expect-error identity 必须是已声明字段的 id
      defineResource({ id: 'a', label: 'A', identity: 'nope', provider: 'a', menu: { path: '/a' }, fields }),
      // @ts-expect-error 字段里的未知键 lsit 必须报错
      defineResource({ id: 'a', label: 'A', identity: 'id', provider: 'a', menu: { path: '/a' }, fields: [{ id: 'id', kind: 'id', label: '编号', lsit: {} }] }),
      // @ts-expect-error money 字段缺少 currency 与 scale
      defineResource({ id: 'a', label: 'A', identity: 'id', provider: 'a', menu: { path: '/a' }, fields: [{ id: 'id', kind: 'id', label: '编号' }, { id: 'p', kind: 'money', label: '价' }] }),
      // @ts-expect-error text 字段不支持 between 之外的未知运算符
      defineResource({ id: 'a', label: 'A', identity: 'id', provider: 'a', menu: { path: '/a' }, fields: [{ id: 'id', kind: 'id', label: '编号', filter: { op: 'like' } }] }),
      // @ts-expect-error 动作必须声明 ability
      defineResource({ id: 'a', label: 'A', identity: 'id', provider: 'a', menu: { path: '/a' }, fields, actions: [{ id: 'x', label: 'X', scope: 'row' }] }),
      // @ts-expect-error form.span 只能是 6、8、12、24
      defineResource({ id: 'a', label: 'A', identity: 'id', provider: 'a', menu: { path: '/a' }, fields: [{ id: 'id', kind: 'id', label: '编号', form: { span: 7 } }] }),
      // @ts-expect-error 视图缺少 columns
      defineView({ id: 'v', label: 'V' }),
      // @ts-expect-error 项目覆盖不能修改 provider
      defineProject({ provider: 'other' }),
    ]
    expect(typeof bad).toBe('function')
  })
})
