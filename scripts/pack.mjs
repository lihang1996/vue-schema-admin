/**
 * 构建并打出真实 tgz 到 artifacts/，输出文件清单、大小与 sha256，供消费验证与发布前核对。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'artifacts')
execFileSync('node', ['scripts/build.mjs'], { cwd: root, stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
execFileSync('pnpm', ['pack', '--pack-destination', out], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })

const [file] = readdirSync(out).filter((f) => f.endsWith('.tgz'))
if (!file) throw new Error('[pack] 没有生成 tgz')
const tgz = path.join(out, file)
const sha256 = createHash('sha256').update(readFileSync(tgz)).digest('hex')
const list = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' }).trim().split('\n').sort()

const forbidden = list.filter((f) => /\.(test|spec)\.|\/test\/|\/docs\/|\/src\/|\.map$/.test(f))
if (forbidden.length) throw new Error(`[pack] tgz 含不应发布的文件：\n  ${forbidden.join('\n  ')}`)

console.log(JSON.stringify({ file: tgz, bytes: statSync(tgz).size, sha256, files: list.length }, null, 2))
console.log(list.map((f) => `  ${f}`).join('\n'))
