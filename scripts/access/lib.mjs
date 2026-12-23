/**
 * 接入复核的公共部分：命令执行与记录、文档示例提取、沙箱、隔离断言。
 *
 * 验证脚本只读取两样东西：docs/ 里的公开文档与一份 tgz。示例项目里的每个文件都从文档的
 * ` ```lang file=路径 ` 代码块原样提取，所以“文档里写的”就是“被验证的”。
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
/** 工作区根目录：沙箱禁止读取它，证明消费项目没有借用框架源码或 Demo 的依赖。 */
export const workspace = path.resolve(repo, '..')
export const PKG = '@lh199.123/vue-schema-admin'

export const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
export const sha512 = (file) => createHash('sha512').update(readFileSync(file)).digest('base64')
const now = () => new Date().toISOString().slice(11, 19)

/** 逐条记录命令、退出码与输出；任一步失败则最终以非零状态退出。quiet 的报告只记录不输出（用于反例探针）。 */
export class Report {
  commands = []
  steps = []
  lines = []
  quiet = false

  constructor(file, { quiet = false } = {}) {
    this.file = file
    this.quiet = quiet
  }

  log(text) {
    this.lines.push(text)
  }

  section(title) {
    const line = `\n== ${title} ==`
    if (!this.quiet) console.log(line)
    this.log(line)
  }

  note(text) {
    if (!this.quiet) console.log(`   ${text}`)
    this.log(`   ${text}`)
  }

  check(name, ok, detail = '') {
    this.steps.push({ name, ok, detail })
    if (!this.quiet) console.log(`${ok ? '通过' : '失败'}  ${name}`)
    this.log(`${now()}  ${ok ? '通过' : '失败'}  ${name}`)
    if (detail) {
      const indented = String(detail).split('\n').map((l) => `        ${l}`).join('\n')
      this.log(indented)
      if (!ok && !this.quiet) console.log(indented)
    }
    if (!ok && !this.quiet) process.exitCode = 1
    return ok
  }

  /** 执行一条命令并记录。expect 是期望的退出码（默认 0）；返回 { code, out }。 */
  run(name, command, args, { cwd, env, expect = 0, sandbox = false, profile, timeout = 600_000 } = {}) {
    const full = sandbox ? ['sandbox-exec', ['-f', profile, command, ...args]] : [command, args]
    const started = Date.now()
    const r = spawnSync(full[0], full[1], {
      cwd,
      encoding: 'utf8',
      timeout,
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, CI: 'true', FORCE_COLOR: '0', NO_COLOR: '1', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false', ...env },
    })
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()
    const command2 = `${command} ${args.join(' ')}`
    this.log(`\n$ ${sandbox ? '[sandbox] ' : ''}${command2}\n${cwd}\n${out}\n[exit ${r.status}] ${Date.now() - started}ms`)
    const ok = r.status === expect
    if (ok) this.commands.push(command2)
    this.check(`${name}（期望退出码 ${expect}）`, ok, ok ? (out.length > 400 ? `${out.slice(0, 400)}…` : out) : `${out.slice(-2000)}\n实际退出码 ${r.status}`)
    return { code: r.status, out, ok }
  }

  save() {
    mkdirSync(path.dirname(this.file), { recursive: true })
    const passed = this.steps.filter((s) => s.ok).length
    const summary = { at: new Date().toISOString(), node: process.version, passed, failed: this.steps.length - passed, steps: this.steps }
    writeFileSync(this.file.replace(/\.json$/, '.log'), `${this.lines.join('\n')}\n`)
    writeFileSync(this.file, `${JSON.stringify(summary, null, 2)}\n`)
    console.log(`\n共 ${String(this.steps.length)} 项：通过 ${String(passed)}，失败 ${String(this.steps.length - passed)}`)
    console.log(`记录：${this.file}`)
    return summary.failed === 0 ? 0 : 1
  }
}

/** 解析一份文档里全部带 file= 的代码块：路径 → 内容。同一文档里同一个路径只能出现一次。 */
export function examples(doc) {
  const text = readFileSync(path.join(repo, 'docs', doc), 'utf8')
  const out = new Map()
  for (const [, lang, file, code] of text.matchAll(/^```([a-z]+) file=(\S+)\s*\n([\s\S]*?)^```\s*$/gm)) {
    if (out.has(file)) throw new Error(`${doc} 里有两个 ${file} 示例`)
    out.set(file, { lang, code })
  }
  return out
}

/** 实际被提取过的示例：`文档:路径`。收尾时与文档里的全部示例比对，确认没有一个只是写了没验证。 */
export const extracted = new Set()

/** 把文档示例写进项目目录：files 是 [文档, 示例路径, 目标路径（可省略）] 的数组。 */
export function writeExamples(dir, files) {
  for (const [doc, file, target = file] of files) {
    const found = examples(doc).get(file)
    if (!found) throw new Error(`${doc} 里没有 file=${file} 的示例`)
    extracted.add(`${doc}:${file}`)
    write(dir, target, found.code)
  }
}

export function write(dir, file, content) {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
  writeFileSync(path.join(dir, file), content.endsWith('\n') ? content : `${content}\n`)
}

export const read = (dir, file) => readFileSync(path.join(dir, file), 'utf8')


/** README 里以“// 路径”或“<!-- 路径 -->”开头的第一行标注了文件：节选也要能编译、能运行。 */
export function readmeExample(file) {
  const text = readFileSync(path.join(repo, 'README.md'), 'utf8')
  const literal = file.replaceAll('.', '\\.').replaceAll('/', '\\/')
  const match = new RegExp(`^\`\`\`[a-z]+\\n(?:// ${literal}\\n|<!-- ${literal} -->\\n)([\\s\\S]*?)^\`\`\``, 'm').exec(text)
  if (!match) throw new Error(`README.md 里没有以 ${file} 标注的代码块`)
  extracted.add(`README.md:${file}`)
  return match[1]
}

/** 在系统临时目录下建一个空的工作目录；拒绝建在工作区里。 */
export function makeWork() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vsa-access-'))
  if (dir.startsWith(workspace)) throw new Error('工作目录不能建在工作区里')
  return dir
}

/** 取一个当前空闲的本机端口。 */
export const sandboxable = process.platform === 'darwin' && !process.env.VSA_ACCESS_NO_SANDBOX
let profileFile = null

/** macOS 沙箱配置：除了禁止读取整个工作区，其余保持默认。 */
export function sandboxProfile() {
  if (!sandboxable) return null
  profileFile ??= path.join(os.tmpdir(), `vsa-access-deny-${process.pid}.sb`)
  writeFileSync(profileFile, `(version 1)\n(allow default)\n(deny file-read* (subpath ${JSON.stringify(workspace)}))\n`)
  return profileFile
}

export function sandboxOptions() {
  const profile = sandboxProfile()
  return profile ? { sandbox: true, profile } : {}
}

/** 列出目录下的全部文件与软链。软链只登记、不跟随：指向项目外的软链（甚至是循环的）不会被走进去。 */
export function walkFiles(dir) {
  const out = []
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isSymbolicLink()) out.push(full)
      else if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  visit(dir)
  return out.sort()
}

function tgzFiles(tgz) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'vsa-access-tgz-'))
  try {
    spawnSync('tar', ['-xzf', tgz, '-C', tmp], { encoding: 'utf8' })
    const unpacked = path.join(tmp, 'package')
    return Object.fromEntries(walkFiles(unpacked).map((file) => [path.relative(unpacked, file), sha256(file)]))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

/** 从锁文件读出全部已安装的包名。 */
export function lockedNames(dir) {
  const names = new Set()
  for (const key of Object.keys(JSON.parse(read(dir, 'package-lock.json')).packages ?? {})) {
    const name = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(key)?.[1]
    if (name) names.add(name)
  }
  return [...names].sort()
}

/**
 * 隔离断言：项目只通过 vendor/ 里的 tgz 依赖框架，已安装内容与 tgz 逐文件一致，
 * 没有软链指向项目之外，依赖树里没有不该出现的包，源码与清单里没有指向框架源码或本机的路径。
 */
export function assertIsolation(report, dir, { forbidden = [], required = [], label = '隔离' } = {}) {
  const manifest = JSON.parse(read(dir, 'package.json'))
  const spec = manifest.dependencies?.[PKG] ?? manifest.devDependencies?.[PKG]
  const lock = JSON.parse(read(dir, 'package-lock.json')).packages ?? {}
  const entries = Object.entries(lock).filter(([key]) => key.endsWith(`node_modules/${PKG}`))
  const entry = entries[0]?.[1] ?? {}
  const vendor = /^file:(vendor\/[^/]+\.tgz)$/.exec(entry.resolved ?? '')?.[1]
  // npm 会把 file:./vendor/x.tgz 规范成 file:vendor/x.tgz 写进锁文件。
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.replace(/^file:\.\//, 'file:') === b.replace(/^file:\.\//, 'file:')
  report.check(`${label}：清单与锁文件只指向 vendor/ 里的一个 tgz`, entries.length === 1 && vendor !== null && same(spec, entry.resolved), `清单：${String(spec)}\n锁文件：${entries.map(([k, v]) => `${k} → ${String(v.resolved)}`).join('；') || '没有框架包'}`)
  if (vendor) {
    const tgz = path.join(dir, vendor)
    report.check(`${label}：tgz 的 SHA-512 与锁文件 integrity 一致`, entry.integrity === `sha512-${sha512(tgz)}`, `${vendor}  SHA-256 ${sha256(tgz)}`)
    const installed = path.join(dir, 'node_modules', PKG)
    const real = realpathSync(installed)
    report.check(`${label}：框架包是项目内的真实目录，不经过软链`, !lstatSync(installed).isSymbolicLink() && real.startsWith(`${realpathSync(dir)}${path.sep}`), real)
    const expected = tgzFiles(tgz)
    const actual = Object.fromEntries(walkFiles(installed).map((file) => [path.relative(installed, file), sha256(file)]))
    const differ = Object.keys(expected).filter((file) => expected[file] !== actual[file])
    const extra = Object.keys(actual).filter((file) => !(file in expected))
    report.check(`${label}：已安装的框架包与 tgz 逐文件一致（${String(Object.keys(expected).length)} 个文件）`, differ.length === 0 && extra.length === 0, `不一致：${differ.join('、') || '无'}；多出：${extra.join('、') || '无'}`)
  }

  const links = walkFiles(path.join(dir, 'node_modules')).filter((file) => lstatSync(file).isSymbolicLink())
  const outside = links.filter((link) => !realpathSync(link).startsWith(`${realpathSync(dir)}${path.sep}`))
  report.check(`${label}：node_modules 里的软链都在项目内（共 ${String(links.length)} 个）`, outside.length === 0, outside.slice(0, 5).join('\n'))

  const names = lockedNames(dir)
  const found = forbidden.filter((name) => names.includes(name))
  report.check(`${label}：依赖树里没有 ${forbidden.join('、')}`, found.length === 0, `依赖树共 ${String(names.length)} 个包${found.length ? `，出现：${found.join('、')}` : ''}`)
  const missing = required.filter((name) => !names.includes(name))
  report.check(`${label}：依赖树里有 ${required.join('、')}`, missing.length === 0, missing.join('、'))

  const sources = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(?:[cm]?[jt]s|vue|json|html)$/.test(e.name) && !/^(?:node_modules|dist)\//.test(path.relative(dir, path.join(e.parentPath, e.name))))
    .map((e) => path.join(e.parentPath, e.name))
  const bad = /\/Users\/|Vue-Schema-Admin-Workspace|["'](?:link|workspace):|["']file:(?!\.?\/?vendor\/)/
  const leaked = sources.filter((file) => bad.test(readFileSync(file, 'utf8')))
  report.check(`${label}：源码与配置里没有 link:、workspace:、绝对路径或指向框架源码的写法`, leaked.length === 0, leaked.map((f) => path.relative(dir, f)).join('\n'))

  // 借用上级 node_modules：从项目向上到根目录，任何一级都不该有依赖。
  const ancestors = []
  for (let cur = path.dirname(dir); ; cur = path.dirname(cur)) {
    if (existsSync(path.join(cur, 'node_modules'))) ancestors.push(cur)
    if (path.dirname(cur) === cur) break
  }
  report.check(`${label}：上级目录没有 node_modules（没有借用上级依赖）`, ancestors.length === 0, ancestors.join('\n'))
  return names
}

