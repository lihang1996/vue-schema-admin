import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'supplier',
  label: '供应商',
  identity: 'code',
  provider: 'supplier',
  menu: { path: '/suppliers', icon: 'truck', order: 20, ability: 'supplier.view' },
  fields: [
    { id: 'code', kind: 'id', label: '编码', list: { width: 120 } },
    { id: 'name', kind: 'text', label: '名称', list: { width: 240 }, form: { required: true, span: 24 }, filter: { op: 'contains', sensitive: true } },
    {
      id: 'province',
      kind: 'enum',
      label: '省份',
      list: false,
      form: { required: true, group: '地址' },
      options: [
        { value: 'zj', label: '浙江' },
        { value: 'js', label: '江苏' },
        { value: 'sh', label: '上海' },
      ],
    },
    { id: 'city', kind: 'enum', label: '城市', source: 'provider', options: [], list: { width: 120 }, form: { required: true, group: '地址', dependsOn: ['province'] } },
    { id: 'contracted', kind: 'boolean', label: '签约', trueText: '已签约', falseText: '未签约', list: { width: 110 }, filter: { op: 'eq' } },
  ],
})
