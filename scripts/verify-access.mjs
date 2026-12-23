#!/usr/bin/env node
/**
 * 接入复核（T7.4，用例 N03）：只凭 docs/ 里的公开文档与一份 tgz，在仓库外重新走一遍接入。
 *
 *   场景 A  从零创建后台：快速开始 → 登录 → 完整示例 → 项目覆盖，浏览器走完增删改查（access/admin.mjs）
 *   场景 B  纯服务端项目：只装框架与 Fastify；同一套前端改为对接它（access/server.mjs）
 *   场景 C  嵌入已有的 Vue 系统：宿主保留自己的配置、版本、登录与请求封装（access/crm.mjs）
 *   N03     三个入口各自严格安装，类型与运行时独立解析（access/entries.mjs）
 *
 * 每个示例项目里的文件都从文档的 ` ```lang file=路径 ` 代码块原样提取，所以验证的就是文档里写的。
 * 命令在 macOS 上用 sandbox-exec 禁止读取整个工作区：读不到框架源码与 Demo 依赖时仍然能够安装、
 * 检查、构建与运行。其他平台用隔离断言代替（软链、依赖树、逐文件比对 tgz）。
 *
 * 用法：node scripts/verify-access.mjs [--tgz <path>] [--out <dir>] [--only a,b,c,n] [--node22 <bin 目录>] [--keep]
 * 先运行 pnpm pack:tgz。报告与完整命令输出写到 --out（默认 docs/t7.4-access）。
 */
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runAdmin } from './access/admin.mjs'
import { runCrm } from './access/crm.mjs'
import { runEntries } from './access/entries.mjs'
import { Report, extracted, makeWork, repo, sha256 } from './access/lib.mjs'
import { runServer } from './access/server.mjs'

const PUBLIC_DOCS = ['README.md', 'docs/getting-started.md', 'docs/backend.md', 'docs/model.md', 'docs/data-provider.md', 'docs/auth.md', 'docs/customization.md', 'docs/embed.md', 'docs/server.md', 'docs/api.md', 'docs/faq.md']
/** 文档里的关键命令 → 验证脚本里真实执行它的写法。 */
const COMMANDS = ['vsa check', 'vsa dev', 'vsa build', 'vsa preview', 'vsa --help', '--port', '--host', '--root', '--api', 'npm install', 'npm run typecheck', 'npm start', 'npm run build', 'npm run dev', 'npx vue-tsc --noEmit', 'shasum -a 256']

const argv = process.argv.slice(2)
const option = (name) => {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}
const only = (option('--only') ?? 'a,b,c,n').split(',').map((item) => item.trim()).filter(Boolean)
const keep = argv.includes('--keep')
// 可选：另一个 Node 版本的 bin 目录（例如没有默认开启类型剥离的 Node 22），用来核对文档里的环境要求。
const node22 = option('--node22')
const out = path.resolve(option('--out') ?? path.join(repo, 'docs', 't7.4-access'))
const artifacts = path.join(repo, 'artifacts')
const tgz = option('--tgz') ?? path.join(artifacts, 'lh199.123-vue-schema-admin-' + JSON.parse(readFileSync(path.join(repo, 'package.json'), 'utf8')).version + '.tgz')
if (!existsSync(tgz)) throw new Error(`找不到 tgz：${tgz}\n先运行 pnpm pack:tgz，或用 --tgz 指定`)

const report = new Report(path.join(out, 'access-report.json'))
const read = (file) => readFileSync(path.join(repo, file), 'utf8')
/** 文档里可以链接到的锚点：GitHub 风格的标题锚点（小写，去掉标点，空白换成连字符）与手写的 <a id="…">。 */
function anchorsOf(markdown) {
  const explicit = [...markdown.matchAll(/<(?:a|\w+)[^>]*\b(?:id|name)="([^"]+)"/g)].map((match) => match[1])
  const headings = markdown
    .split('\n')
    .filter((line) => /^#{1,6} /.test(line))
    .map((line) => line.replace(/^#{1,6} +(.*?)\s*#*$/, '$1').trim().toLowerCase().replace(/[`*_[\]]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-'))
  return new Set([...explicit, ...headings])
}

function checkDocs() {
  report.section('文档自身')
  const anchors = new Map()
  const broken = []
  const examples = new Set()
  let links = 0
  for (const file of PUBLIC_DOCS) {
    const text = read(file)
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue
      links += 1
      const [withoutHash, hash] = target.split('#')
      const resolved = withoutHash === '' ? file : path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURIComponent(withoutHash)))
      if (!existsSync(path.join(repo, resolved))) broken.push(`${file} → ${target}（文件不存在）`)
      else if (hash !== undefined && resolved.endsWith('.md') && !(anchors.get(resolved) ?? anchors.set(resolved, anchorsOf(read(resolved))).get(resolved))?.has(decodeURIComponent(hash))) broken.push(`${file} → ${target}（没有这个标题）`)
    }
    for (const [, tag] of text.matchAll(/^```[a-z]+ file=(\S+)\s*$/gm)) examples.add(`${path.basename(file)}:${tag}`)
    // README 的节选以第一行的路径注释标注文件，同样算作文档里的示例。
    if (file === 'README.md') for (const [, tag] of text.matchAll(/^```[a-z]+\n(?:\/\/|<!--) (\S+?)(?: -->)?\n/gm)) examples.add(`README.md:${tag}`)
  }
  report.check(`公开文档里的 ${String(links)} 个相对链接与锚点都有效`, broken.length === 0, broken.join('\n'))
  return examples
}

/** 文档里的每个示例文件都被某个场景实际提取过（writeExamples 记录）。 */
function checkExamples(examplesInDocs) {
  const unverified = [...examplesInDocs].filter((key) => !extracted.has(key))
  report.check(`文档里的 ${String(examplesInDocs.size)} 个示例文件全部被提取并验证`, unverified.length === 0, unverified.join('\n'))
}

/** 文档里的关键命令都在验证脚本里真实执行。 */
function checkCommands() {
  const docs = PUBLIC_DOCS.map(read).join('\n')
  for (const command of COMMANDS) {
    const ran = report.commands.some((line) => (' ' + line + ' ').includes(' ' + command + ' '))
    report.check(`关键命令「${command}」有文档和执行记录`, docs.includes(command) && ran, !ran ? '未记录执行' : '')
  }
}

const work = makeWork()
const shots = Object.fromEntries(['quickStart', 'list', 'create', 'conflict', 'detail', 'diagnostics', 'fullstack', 'narrow', 'dark', 'customers', 'owner'].map((name) => [name, path.join(out, 'screenshots', `${name}.png`)]))
mkdirSync(path.join(out, 'screenshots'), { recursive: true })

report.section('环境')
report.note(`Node ${process.version}，npm ${execSync('npm -v', { encoding: 'utf8' }).trim()}，${process.platform} ${os.release()}`)
report.note(`tgz：${tgz}（${String(readFileSync(tgz).length)} 字节，SHA-256 ${sha256(tgz)}）`)
report.note(`工作目录（工作区之外）：${work}`)

const examplesInDocs = checkDocs()
let admin = null
for (const [key, title, run] of [
  ['a', '场景 A · 从零创建后台', async () => (admin = await runAdmin(report, { work, tgz, shots }))],
  [
    'b',
    '场景 B · 纯服务端与全栈',
    async () => {
      await runServer(report, { work, tgz, admin, shots, node22 })
    },
  ],
  ['c', '场景 C · 嵌入已有的 Vue 系统', async () => runCrm(report, { work, tgz, shots })],
  ['n', 'N03 · 入口独立解析', async () => runEntries(report, { work, tgz, viteFrom: admin.dir })],
]) {
  if (!only.includes(key)) {
    report.section(`${title}：按 --only 跳过，不计为通过`)
    continue
  }
  if ((key === 'b' || key === 'n') && admin === null) {
    report.section(`${title}：未执行（依赖场景 A 的产物，--only 里要包含 a）`)
    continue
  }
  try {
    await run()
  } catch (error) {
    report.check(`${title}：流程中断`, false, error instanceof Error ? `${error.message}\n${(error.stack ?? '').split('\n').slice(1, 7).join('\n')}` : String(error))
  }
}

if (only.length === 4) {
  checkExamples(examplesInDocs)
  checkCommands()
}

const failed = report.steps.some((step) => !step.ok)
if (keep || failed) report.note(`工作目录保留在 ${work}，便于排查`)
else rmSync(work, { recursive: true, force: true })
process.exit(report.save())
