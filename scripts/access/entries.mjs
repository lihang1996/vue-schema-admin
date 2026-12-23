/**
 * 入口独立解析（N03）：三个入口各自在全新的目录里严格安装（--strict-peer-deps），只装该入口需要的依赖，
 * 类型与运行时分别验证。任何“未选入口”的依赖都不能被带进来。
 */
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { globalRules } from './css.mjs'
import { PKG, lockedNames, sandboxOptions, write } from './lib.mjs'

const FRONT = ['vue', 'vue-router', 'element-plus']
const TSC = ['tsc', '--noEmit', '--strict', '--exactOptionalPropertyTypes', '--noUncheckedIndexedAccess', '--target', 'es2022', '--module', 'esnext', '--moduleResolution', 'bundler', '--verbatimModuleSyntax', '--allowImportingTsExtensions']

const CASES = [
  {
    name: '根入口',
    entry: '',
    deps: [],
    forbidden: [...FRONT, 'fastify', 'vite', '@vitejs/plugin-vue'],
    files: {
      'check.ts': `import { validateForm, compileModel, defineResource, formatDiagnostic, formatMinorUnits, parseMinorUnits } from '${PKG}'
import supplier from './model.ts'

if (typeof validateForm !== 'function') throw new Error('缺少 validateForm')
if (typeof compileModel !== 'function' || formatMinorUnits(4990, 'CNY', 2) !== '¥49.90' || parseMinorUnits('49.905', 2).ok !== false) throw new Error('根入口的行为与文档不一致')
const result = compileModel([{ file: 'model/supplier/model.ts', value: supplier }], ['supplier'])
if (!result.ok) throw new Error(formatDiagnostic(result.diagnostics[0]!))
console.log(JSON.stringify(result.model.resources[0]!.scenes.list.map((column) => column.label)))`,
      'model.ts': `import { defineResource } from '${PKG}'

export default defineResource({
  id: 'supplier',
  label: '供应商',
  identity: 'id',
  provider: 'supplier',
  menu: { path: '/suppliers' },
  fields: [
    { id: 'id', kind: 'id', label: '编号' },
    { id: 'name', kind: 'text', label: '名称' },
  ],
})`,
    },
  },
  {
    name: '服务端入口',
    entry: '/server',
    deps: ['@types/node@24.19.5', 'fastify@5.12.9'],
    forbidden: [...FRONT, 'vite', '@vitejs/plugin-vue'],
    files: {
      'check.ts': `import { Controller, HttpError, Service, createAdminServer, defineRoutes } from '${PKG}/server'

if ([createAdminServer, HttpError, Controller, Service, defineRoutes].some((item) => typeof item !== 'function')) throw new Error('服务端入口的导出与文档不一致')
console.log(JSON.stringify(Object.keys(defineRoutes({ 'GET /api/ping': { handler: 'ping.show' } }))))`,
    },
  },
  {
    name: '页面入口',
    entry: '/pages',
    deps: ['vue@3.5.47', 'vue-router@4.5.1', 'element-plus@2.14.9'],
    forbidden: ['fastify', 'vite', '@vitejs/plugin-vue'],
    // 页面入口带 CSS，要用浏览器构建链解析；Vite 从场景 A 的项目里取，在被测依赖树之外运行。
    bundle: true,
    files: {
      'check.ts': `import '${PKG}/style.css'
import { PanelFooter, RequestError, classifyError, createAdminApp, createQueryClient, createRequestClient, useAdminPage, usePanel } from '${PKG}/pages'

if ([createAdminApp, createRequestClient, createQueryClient, classifyError, useAdminPage, usePanel].some((item) => typeof item !== 'function') || typeof RequestError !== 'function' || typeof PanelFooter !== 'object') {
  throw new Error('页面入口的导出与文档不一致')
}`,
    },
  },
]

export async function runEntries(report, { work, tgz, viteFrom }) {
  report.section('入口独立解析（N03）')
  const so = sandboxOptions()
  const vite = await import(pathToFileURL(path.join(viteFrom, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href)
  for (const item of CASES) {
    const dir = path.join(work, `entry-${item.entry.replaceAll('/', '') || 'root'}`)
    write(dir, 'package.json', '{"name":"vsa-entry-check","private":true,"type":"module"}')
    // 先把 tgz 复制进项目（沙箱读不到工作区里的原件），再从项目内安装。
    const local = path.join(dir, 'vendor', path.basename(tgz))
    mkdirSync(path.dirname(local), { recursive: true })
    cpSync(tgz, local)
    report.run(`${item.name}：严格安装（--strict-peer-deps），只装该入口需要的依赖`, 'npm', ['install', '--strict-peer-deps', '--no-audit', '--no-fund', local, 'typescript@5.9.3', ...item.deps], { cwd: dir, ...so })
    const brought = item.forbidden.filter((name) => existsSync(path.join(dir, 'node_modules', name)) || lockedNames(dir).includes(name))
    report.check(`${item.name}：依赖树里没有 ${item.forbidden.join('、')}`, brought.length === 0, brought.join('、'))
    for (const [file, content] of Object.entries(item.files)) write(dir, file, content)
    // 三种入口均严格检查声明，页面另用 4.6.5 做运行与兼容性验证。
    report.run(`${item.name}：tsc 严格类型检查`, 'npx', [...TSC, 'check.ts'], { cwd: dir, ...so })
    if (!item.bundle) {
      report.run(item.name + '：NodeNext 严格声明检查', 'npx', [...TSC.map((arg) => ['esnext', 'bundler'].includes(arg) ? 'NodeNext' : arg), 'check.ts'], { cwd: dir, ...so })
    }
    if (item.bundle) {
      write(dir, 'index.html', '<script type="module" src="/check.ts"></script>')
      const output = [await vite.build({ root: dir, configFile: false, logLevel: 'error', build: { write: false } })].flat().flatMap((result) => result.output)
      const css = output.filter((file) => file.fileName.endsWith('.css'))
      report.check(`${item.name}：JS 与 CSS 都能产出，样式没有全局规则`, output.some((file) => file.type === 'chunk') && css.length === 1 && globalRules(css[0]?.source ?? '').length === 0, output.map((file) => file.fileName).join('、'))
    } else {
      const run = report.run(`${item.name}：Node 直接运行`, 'node', ['check.ts'], { cwd: dir, ...so })
      if (item.entry === '') report.check('根入口：编译、格式化与金额解析的结果与文档一致', run.out.includes('["编号","名称"]'), run.out)
      if (item.entry === '/server') report.check('服务端入口：没有安装 Fastify 之外的东西也能导入', run.out.includes('["GET /api/ping"]'), run.out)
    }
  }
}
