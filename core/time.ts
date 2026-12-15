/**
 * 业务时区换算（technical-design §8.2、§10.3）：日历日期没有时区，时间点带偏移。
 * 只用 Intl，不依赖时区库；夏令时切换日按当天零点的偏移计算。
 */

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

/** 某一时刻在 timeZone 中相对 UTC 的偏移，单位分钟（东八区为 480）。 */
export function offsetMinutes(time: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(time)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((asUtc - Math.floor(time / 1000) * 1000) / 60_000)
}

function offsetText(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

/** 把 timeZone 中的墙上时间换成带偏移的 ISO 文本。 */
function wallToIso(y: number, m: number, d: number, hh: number, mm: number, timeZone: string): string {
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  let offset = offsetMinutes(guess, timeZone)
  offset = offsetMinutes(guess - offset * 60_000, timeZone)
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mm)}:00${offsetText(offset)}`
}

/**
 * 日历日期在业务时区的零点。
 *
 * @example
 * startOfDay('2026-12-14', 'Asia/Shanghai') // '2026-12-14T00:00:00+08:00'
 */
export function startOfDay(date: string, timeZone: string): string | null {
  const m = DATE.exec(date)
  if (!m || !isCalendarDate(date)) return null
  return wallToIso(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, timeZone)
}

/**
 * 日历日期的次日零点：全天范围按左闭右开转换时用作右端。
 *
 * @example
 * nextDay('2026-12-14', 'Asia/Shanghai') // '2026-12-15T00:00:00+08:00'
 */
export function nextDay(date: string, timeZone: string): string | null {
  const m = DATE.exec(date)
  if (!m || !isCalendarDate(date)) return null
  const next = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1))
  return wallToIso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, timeZone)
}

/** 输入框的本地时间（YYYY-MM-DDTHH:mm，按业务时区理解）→ 带偏移的 ISO。 */
export function localToIso(local: string, timeZone: string): string | null {
  const m = LOCAL.exec(local)
  if (!m) return null
  return wallToIso(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), timeZone)
}

/** 带偏移的 ISO → 业务时区的本地时间（YYYY-MM-DDTHH:mm），供输入框回显。 */
export function isoToLocal(iso: string, timeZone: string): string | null {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(time)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const m = DATE.exec(value)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}
