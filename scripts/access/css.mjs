/**
 * 样式隔离检查：找出不限定在实例根节点内的规则。
 * 框架的规则都挂在 .vsa / data-vsa / .el- 下；选择器里没有这些、也不是关键帧或 @font-face 的规则视为全局规则。
 */
export function globalRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out = []
  const stack = []
  let buf = ''
  let current = null
  for (const ch of text) {
    if (ch === '{') {
      const head = buf.trim()
      buf = ''
      if (head.startsWith('@') || stack.some((s) => s === 'frame' || s.startsWith('@keyframes') || s.startsWith('@font-face'))) {
        stack.push(head.startsWith('@') ? head : 'frame')
        continue
      }
      const loose = head.split(/,(?![^(]*\))/).filter((selector) => !/\.vsa|data-vsa|\.el-|\[data-v-[0-9a-f]+\]/.test(selector.trim()))
      current = loose.length > 0 ? loose.join(', ') : null
      stack.push('rule')
    } else if (ch === '}') {
      if (stack.pop() === 'rule' && current) out.push(current)
      current = null
      buf = ''
    } else {
      buf += ch
    }
  }
  return out
}
