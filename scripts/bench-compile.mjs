/**
 * 编译基线（development-plan 阶段 3 退出条件）：100 个字段的资源 + 一个项目覆盖 + 两个视图，
 * 记录 compileModel 的 P50 / P95。只记录，不设阈值。依赖 dist/，先运行 pnpm build。
 *
 * 用法：node scripts/bench-compile.mjs [--runs 500]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { compileModel } = await import(path.join(root, 'dist/index.js'))
const runsArg = process.argv.indexOf('--runs')
const RUNS = runsArg > 0 ? Number(process.argv[runsArg + 1]) : 500
const WARMUP = 50

const KINDS = ['text', 'integer', 'money', 'enum', 'boolean', 'datetime']
function field(i) {
  const kind = KINDS[i % KINDS.length]
  const base = { id: `f${i}`, kind, label: `字段 ${i}` }
  switch (kind) {
    case 'text':
      return { ...base, filter: { op: 'contains' }, form: { required: i % 4 === 0 }, rules: { maxLength: 80 } }
    case 'integer':
      return { ...base, filter: { op: 'between' }, rules: { min: 0 }, form: i > 2 ? { dependsOn: [`f${i - 1}`] } : {} }
    case 'money':
      return { ...base, currency: 'CNY', scale: 2, rules: { min: 0 }, default: 0 }
    case 'enum':
      return { ...base, filter: { op: 'in' }, options: [{ value: 'a', label: 'A', tone: 'success' }, { value: 'b', label: 'B' }], default: 'a' }
    case 'boolean':
      return { ...base, detail: { group: '开关' } }
    default:
      return { ...base, list: false, form: false, detail: { group: '系统' } }
  }
}

const resource = {
  id: 'wide',
  label: '宽表',
  identity: 'id',
  provider: 'wide',
  menu: { path: '/wide' },
  fields: [{ id: 'id', kind: 'id', label: '编号' }, ...Array.from({ length: 99 }, (_, i) => field(i + 1))],
  actions: [{ id: 'export', label: '导出', scope: 'page', ability: 'wide.export' }],
}
const project = {
  fields: Array.from({ length: 20 }, (_, i) => ({ id: `f${i * 5 + 1}`, label: `覆盖 ${i}` })),
  remove: { fields: ['f2', 'f3'] },
  move: [{ field: 'f10', after: 'id' }],
}
const view = (id) => ({ id, label: id, columns: Array.from({ length: 12 }, (_, i) => `f${i * 7 + 1}`) })
const entries = [
  { file: 'model/wide/model.ts', value: resource },
  { file: 'model/wide/project/east.ts', value: project },
  { file: 'model/wide/view/a.ts', value: view('a') },
  { file: 'model/wide/view/b.ts', value: view('b') },
]

function measure(project) {
  const first = compileModel(entries, ['wide'], { project })
  if (!first.ok) throw new Error(JSON.stringify(first.diagnostics, null, 2))
  for (let i = 0; i < WARMUP; i += 1) compileModel(entries, ['wide'], { project })
  const samples = []
  for (let i = 0; i < RUNS; i += 1) {
    const start = performance.now()
    compileModel(entries, ['wide'], { project })
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const at = (q) => Number(samples[Math.min(samples.length - 1, Math.floor(q * samples.length))].toFixed(3))
  return { p50: at(0.5), p95: at(0.95), max: Number(samples.at(-1).toFixed(3)), columns: first.model.resources[0].scenes.list.length }
}

const result = {
  date: new Date().toISOString(),
  node: process.version,
  platform: `${os.platform()} ${os.arch()}`,
  cpu: os.cpus()[0]?.model ?? 'unknown',
  fields: resource.fields.length,
  runs: RUNS,
  unit: 'ms',
  base: measure(null),
  project: measure('east'),
}
mkdirSync(path.join(root, 'artifacts'), { recursive: true })
writeFileSync(path.join(root, 'artifacts/compile-baseline.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log(`100 字段编译（${RUNS} 次）`)
console.log(`  基础定义：P50 ${result.base.p50} ms，P95 ${result.base.p95} ms`)
console.log(`  项目覆盖：P50 ${result.project.p50} ms，P95 ${result.project.p95} ms`)
console.log('  已写入 artifacts/compile-baseline.json')
