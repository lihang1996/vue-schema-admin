// E1 纯核心：只用根入口，在没有 Vue、没有服务框架的 Node ESM 环境中编译一个模型。
import { compileModel, defineResource, formatDiagnostic } from '@lh199.123/vue-schema-admin'

const product = defineResource({
  id: 'product',
  label: '商品',
  identity: 'id',
  provider: 'product',
  menu: { path: '/products' },
  fields: [{ id: 'id', kind: 'id', label: '编号' }],
})
const ok = compileModel([{ file: 'model/product/model.ts', value: product }], ['product'])
const bad = compileModel([{ file: 'model/product/model.ts', value: { ...product, provider: 'prodcut' } }], ['product'])
if (!ok.ok || bad.ok) throw new Error('根入口编译结果不符合预期')
console.log(JSON.stringify({ resources: ok.model.resources.length, diagnostic: formatDiagnostic(bad.diagnostics[0]).split('\n')[0] }))
