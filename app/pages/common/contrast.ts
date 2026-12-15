/**
 * 品牌色对比度检查（ui-design §3）：宿主替换主色后，主色与主色上的文字对比必须 ≥ 4.5:1。
 * 只解析十六进制颜色；其他写法（rgb()、color-mix()）跳过不判断。
 */
function channel(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace(/^#/, '')
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [number, number, number]
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** 两个十六进制颜色的对比度；无法解析时返回 null。 */
export function contrastRatio(a: string, b: string): number | null {
  const ca = channel(a)
  const cb = channel(b)
  if (!ca || !cb) return null
  const [hi, lo] = [luminance(ca), luminance(cb)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** 读取实例根节点上的主色与主色文字，不达标时返回警告文字。 */
export function brandWarning(el: Element): string | null {
  if (typeof getComputedStyle !== 'function') return null
  const style = getComputedStyle(el)
  const primary = style.getPropertyValue('--vsa-primary')
  const on = style.getPropertyValue('--vsa-on-primary')
  const ratio = contrastRatio(primary, on)
  if (ratio === null || ratio >= 4.5) return null
  return `[vsa] 品牌色 ${primary.trim()} 与 --vsa-on-primary ${on.trim()} 的对比度只有 ${ratio.toFixed(2)}:1，低于 4.5:1，主按钮文字可能看不清。换一个更深的主色，或调整 --vsa-on-primary。`
}
