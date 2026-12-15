import type { ModelEntry, ProjectDef, ResourceDef, ViewDef } from '../../core/types'

/**
 * 验收用目录模型（technical-design §7.2）：基础商品列表 5 列，华东与华南两个项目覆盖，加一个库存巡检视图。
 */
export const catalog = {
  id: 'catalog',
  label: '商品',
  identity: 'id',
  provider: 'catalog',
  menu: { path: '/catalog', icon: 'box' },
  fields: [
    { id: 'id', kind: 'id', label: '编号', filter: { op: 'eq' } },
    { id: 'name', kind: 'text', label: '名称', filter: { op: 'contains', required: true }, form: { required: true, span: 24 }, rules: { maxLength: 40 } },
    { id: 'price', kind: 'money', label: '售价', currency: 'CNY', scale: 2, filter: { op: 'between' }, form: { required: true }, rules: { min: 0 }, default: 0 },
    { id: 'stock', kind: 'integer', label: '库存', rules: { min: 0 }, detail: { group: '库存' } },
    {
      id: 'status',
      kind: 'enum',
      label: '状态',
      filter: { op: 'in' },
      default: 'active',
      options: [
        { value: 'active', label: '启用', tone: 'success' },
        { value: 'inactive', label: '已停用' },
      ],
    },
    { id: 'updatedAt', kind: 'datetime', label: '更新于', list: false, form: false, detail: { group: '系统' } },
  ],
  actions: [
    { id: 'disable', label: '停用', scope: 'row', ability: 'catalog.disable', confirm: '确认停用该商品', danger: true },
    { id: 'export', label: '导出', scope: 'page', ability: 'catalog.export' },
  ],
} as const satisfies ResourceDef

/** 华东：库存移到名称后，移除售价，增加盘点动作。 */
export const east: ProjectDef = {
  move: [{ field: 'stock', after: 'name' }],
  remove: { fields: ['price'] },
  actions: [{ id: 'stocktake', label: '盘点', scope: 'batch', ability: 'catalog.stocktake' }],
}

/** 华南：保留售价，增加渠道字段。 */
export const south: ProjectDef = {
  fields: [{ id: 'channel', kind: 'enum', label: '渠道', options: [{ value: 'store', label: '门店' }, { value: 'online', label: '线上' }] }],
}

/** 华北：只改库存的标题。用来验证未覆盖的标题跟随基础定义。 */
export const north: ProjectDef = {
  label: '商品（华北）',
  fields: [{ id: 'stock', label: '可售库存' }],
}

export const stockView: ViewDef = {
  id: 'stock-check',
  label: '库存巡检',
  columns: ['name', { id: 'stock', width: 160 }, 'status'],
  filters: ['name'],
  actions: ['export'],
}

export const BASE = 'model/catalog/model.ts'
export const files = (base: ResourceDef = catalog): [ModelEntry, ModelEntry, ModelEntry, ModelEntry, ModelEntry] => [
  { file: BASE, value: base },
  { file: 'model/catalog/project/east.ts', value: east },
  { file: 'model/catalog/project/south.ts', value: south },
  { file: 'model/catalog/project/north.ts', value: north },
  { file: 'model/catalog/view/stock-check.ts', value: stockView },
]
