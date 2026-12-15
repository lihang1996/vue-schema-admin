import { defineProject } from '@lh199.123/vue-schema-admin'

/** 华南渠道：保留全部字段，追加销售渠道。 */
export default defineProject({
  fields: [
    {
      id: 'channel',
      kind: 'enum',
      label: '渠道',
      emptyText: '未指定',
      options: [
        { value: 'store', label: '门店' },
        { value: 'online', label: '线上' },
      ],
    },
  ],
})
