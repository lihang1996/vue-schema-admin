#!/usr/bin/env node
/**
 * T7.5 Node 版本矩阵（证据脚本）：在仓库外的三个隔离项目里分别安装候选包（纯核心 / 纯服务端 / 零售前端），
 * 然后用多个 Node 版本各跑一遍三个入口，记录退出码。用来核对 package.json 的 engines 声明。
 *
 *   node docs/phase-7/node-matrix.mjs --tgz <候选包> --node <bin 目录> [--node <bin 目录> ...]
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const argv = process.argv.slice(2)
const values = (name) => argv.flatMap((arg, i) => (arg === name && argv[i + 1] ? [argv[i + 1]] : []))
const tgz = path.resolve(values('--tgz')[0] ?? '')
const bins = values('--node')
if (!tgz || bins.length === 0) throw new Error('用法：--tgz <候选包> --node <bin 目录> [--node <bin 目录> ...]')
const work = mkdtempSync(path.join(os.tmpdir(), 'vsa-node-matrix-'))
const sh = (cwd, env, command, args) => {
  const r = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env, npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' } })
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }
}
const results = []
try {
  // 安装一次（用当前 Node），之后只换运行时的 Node
  const envs = {
    '纯核心': { deps: [], check: 'check.mjs' },
    '纯服务端': { deps: ['fastify@5.12.9'], check: 'check.mjs' },
    '零售前端': { deps: ['vue@3.5.47', 'vue-router@4.6.5', 'element-plus@2.14.9'], dev: ['vite@8.4.3', '@vitejs/plugin-vue@6.1.1', 'typescript@5.9.3'] },
  }
  const dirs = {}
  for (const [name, env] of Object.entries(envs)) {
    const dir = path.join(work, name)
    mkdirSync(dir, { recursive: true })
    const source = name === '零售前端' ? 'retail' : name === '纯服务端' ? 'server' : 'core'
    cpSync(path.resolve('test/consumers', source, '.'), dir, { recursive: true })
    const install = sh(dir, {}, 'npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', tgz, ...env.deps, ...(env.dev?.length ? ['-D', ...env.dev] : [])])
    if (install.code !== 0) throw new Error(`${name} 安装失败：${install.out.slice(-400)}`)
    dirs[name] = { dir, env }
  }
  console.log('| Node | 纯核心（根入口） | 纯服务端（./server） | 零售前端（vsa check / build） | 类型剥离 |')
  console.log('| --- | --- | --- | --- | --- |')
  for (const bin of bins) {
    const node = path.join(bin, 'node')
    const version = execFileSync(node, ['-v'], { encoding: 'utf8' }).trim()
    const strip = execFileSync(node, ['-p', 'String(process.features && process.features.typescript)'], { encoding: 'utf8' }).trim()
    const cell = (name, args) => {
      const { dir, env } = dirs[name]
      const r = sh(dir, { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` }, args[0], args.slice(1))
      results.push({ node: version, strip, entry: name, command: args.join(' '), code: r.code })
      return r.code === 0 ? '通过' : `失败（${r.out.match(/ERR_[A-Z_]+|不能直接加载 TypeScript 文件|Not supported[^\n]*/)?.[0] ?? `exit ${String(r.code)}`}）`
    }
    console.log(`| ${version} | ${cell('纯核心', ['node', 'check.mjs'])} | ${cell('纯服务端', ['node', 'check.mjs'])} | ${cell('零售前端', ['npx', 'vsa', 'check'])} / ${cell('零售前端', ['npx', 'vsa', 'build'])} | ${strip || '无'} |`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
writeFileSync(path.resolve(values('--out')[0] ?? 'docs/phase-7/node-matrix.json'), `${JSON.stringify({ tgz, results }, null, 2)}\n`)
const failed = results.filter((r) => r.code !== 0)
console.log(`\n共 ${String(results.length)} 次执行，失败 ${String(failed.length)} 次（失败都应当落在不支持类型剥离的 Node 上的服务端入口）`)
process.exit(failed.some((r) => r.strip === 'strip' || r.strip === 'transform' || r.entry !== '纯服务端') ? 1 : 0)
