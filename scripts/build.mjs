/**
 * 框架构建：Vite 库构建 → vue-tsc 生成类型声明 → 复制模板、图标与字体许可 → 校验产物齐全。
 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const bin = (name) => path.join(root, 'node_modules', '.bin', name)
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' })

rmSync(dist, { recursive: true, force: true })
run(bin('vite'), ['build', '--logLevel', 'warn'])
run(bin('vue-tsc'), ['-p', 'tsconfig.build.json'])

mkdirSync(path.join(dist, 'view'), { recursive: true })
mkdirSync(path.join(dist, 'licenses'), { recursive: true })
cpSync(path.join(root, 'app/view/entry.tpl'), path.join(dist, 'view/entry.tpl'))
cpSync(path.join(root, 'app/pages/assets/favicon.svg'), path.join(dist, 'favicon.svg'))
cpSync(path.join(root, 'app/pages/assets/logo.svg'), path.join(dist, 'logo.svg'))
cpSync(path.join(root, 'app/pages/assets/fonts/SpaceGrotesk-OFL.txt'), path.join(dist, 'licenses/SpaceGrotesk-OFL.txt'))

// package.json 的 exports 指向的每个文件都必须存在。
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const targets = Object.values(pkg.exports).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)))
const missing = targets.filter((t) => !existsSync(path.join(root, t)))
if (missing.length > 0) {
  console.error(`[build] exports 指向的文件不存在：\n  ${missing.join('\n  ')}`)
  process.exit(1)
}
console.log(`[build] 完成：${targets.length} 个导出目标全部存在`)
