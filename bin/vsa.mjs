#!/usr/bin/env node
/**
 * vsa 命令入口。先确认业务项目装齐了命令所需的可选依赖，再加载真正的实现（dist/cli.js 依赖 vite）。
 * 缺包时一次列出全部缺口，并写明是哪个入口或命令需要它，而不是让 Node 抛出模糊的 ERR_MODULE_NOT_FOUND。
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(path.join(here, '..', 'package.json'), 'utf8'))
const PAGES = `${pkg.name}/pages`

/** 每个命令需要的可选依赖，以及需要它的是谁。 */
const NEEDS = {
  check: [['vite', 'vsa check', true]],
  dev: [
    ['vite', 'vsa dev', true],
    ['@vitejs/plugin-vue', 'vsa dev', true],
    ['vue', PAGES, false],
    ['vue-router', PAGES, false],
    ['element-plus', PAGES, false],
  ],
}
// vite 与 Vue 插件是构建工具（由 vsa dev / build 需要），其余三个是页面入口的运行库。
NEEDS.build = NEEDS.dev.map(([name, , dev]) => [name, name === 'vite' || name === '@vitejs/plugin-vue' ? 'vsa build' : PAGES, dev])
NEEDS.preview = [['vite', 'vsa preview', true]]

function rootOf(argv) {
  const i = argv.indexOf('--root')
  return path.resolve(i >= 0 && argv[i + 1] ? argv[i + 1] : process.cwd())
}

/** 从业务项目与本包位置向上查找 node_modules/<name>（兼容 npm 提升与 pnpm 链接）。 */
function installed(name, from) {
  for (const start of [from, here]) {
    let dir = start
    for (;;) {
      if (existsSync(path.join(dir, 'node_modules', name, 'package.json'))) return true
      const parent = path.dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return false
}

const argv = process.argv.slice(2)

/** 第一个位置参数是命令；--port、--root、--api 后面跟的值不是命令。 */
function commandOf(args) {
  const VALUE_OPTIONS = new Set(['--port', '--root', '--api'])
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (VALUE_OPTIONS.has(arg)) i += 1
    else if (!arg.startsWith('-')) return arg
  }
  return undefined
}

const command = commandOf(argv)
const needs = NEEDS[command] ?? []
const missing = needs.filter(([name]) => !installed(name, rootOf(argv)))

if (missing.length > 0) {
  const lines = missing.map(([name, by]) => `  - ${name}@${pkg.peerDependencies[name]}（${by} 需要）`)
  const spec = (list) => list.map(([name]) => `${name}@"${pkg.peerDependencies[name]}"`).join(' ')
  const runtime = missing.filter(([, , dev]) => !dev)
  const tools = missing.filter(([, , dev]) => dev)
  const install = [runtime.length ? `npm install ${spec(runtime)}` : '', tools.length ? `npm install -D ${spec(tools)}` : ''].filter(Boolean)
  console.error(`[vsa] 缺少 ${missing.length} 个依赖，无法运行 vsa ${command}：\n${lines.join('\n')}\n\n请在项目根目录安装：\n  ${install.join('\n  ')}`)
  process.exit(1)
}

const { run } = await import('../dist/cli.js')
try {
  const code = await run(argv)
  if (code >= 0) process.exit(code)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
