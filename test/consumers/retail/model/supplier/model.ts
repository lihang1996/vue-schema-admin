import { defineResource } from '@lh199.123/vue-schema-admin'

export default defineResource({
  id: 'supplier',
  label: '供应商',
  identity: 'code',
  provider: 'supplier',
  menu: { path: '/suppliers', icon: 'truck', order: 20 },
  fields: [
    { id: 'code', kind: 'id', label: '编码', list: { width: 120 } },
    { id: 'name', kind: 'text', label: '名称' },
    { id: 'city', kind: 'text', label: '城市', list: { width: 120 } },
    { id: 'contracted', kind: 'boolean', label: '签约', trueText: '已签约', falseText: '未签约', list: { width: 110 } },
  ],
})
