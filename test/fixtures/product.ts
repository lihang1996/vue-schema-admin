import type { ResourceDef } from '../../core/types'

/** 测试用商品模型：覆盖全部 7 种字段类型。 */
export const product = {
  id: 'product',
  label: '商品',
  identity: 'id',
  provider: 'product',
  menu: { path: '/products', icon: 'box', order: 10 },
  fields: [
    { id: 'id', kind: 'id', label: '编号', list: { width: 120 } },
    { id: 'name', kind: 'text', label: '名称', list: { width: 260 } },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2 },
    { id: 'stock', kind: 'integer', label: '库存' },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      options: [
        { value: 'active', label: '启用', tone: 'success' },
        { value: 'inactive', label: '已停用' },
      ],
    },
    { id: 'featured', kind: 'boolean', label: '推荐', trueText: '推荐', falseText: '—' },
    { id: 'updatedAt', kind: 'datetime', label: '更新于' },
  ],
} as const satisfies ResourceDef

export const supplier = {
  id: 'supplier',
  label: '供应商',
  identity: 'code',
  provider: 'supplier',
  menu: { path: '/suppliers', icon: 'truck', order: 20 },
  fields: [
    { id: 'code', kind: 'id', label: '编码' },
    { id: 'name', kind: 'text', label: '名称' },
  ],
} as const satisfies ResourceDef
