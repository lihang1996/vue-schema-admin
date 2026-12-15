import { defineProject } from '@lh199.123/vue-schema-admin'

/** 华东渠道：不展示分类，库存紧跟名称，售价改称零售价。 */
export default defineProject({
  fields: [{ id: 'price', label: '零售价' }],
  remove: { fields: ['category'] },
  move: [{ field: 'stock', after: 'name' }],
})
