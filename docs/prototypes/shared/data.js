const icons = {
  box: 'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5m-9 5v10M8 4l9 5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  stock: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  gear: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  search: 'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 15l6 6',
  moon: 'M21 14a9 9 0 1 1-11-11 8.5 8.5 0 0 0 11 11Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
  add: 'M5 12h14M12 5v14',
  close: 'M5 5l14 14M5 19 19 5',
  down: 'M6 9l6 6 6-6',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  refresh: 'M20 9a8 8 0 1 0 0 6M20 3v6h-6',
  filter: 'M3 4h18l-7 8v7l-4 2v-9z',
  rows: 'M3 5h18M3 12h18M3 19h18',
  panel: 'M2 4h20v16H2zM9 4v16',
  edit: 'M15 5l4 4M4 16 17 3l4 4L8 20l-5 1z',
  check: 'M4 12l5 5L20 6',
  swap: 'M3 8h17l-5-5M21 16H4l5 5',
  shop: 'M4 10v11h16V10M2 9l2-6h16l2 6a3 3 0 0 1-5 2 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-5-2M9 21v-6h6v6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l4 2',
  exit: 'M10 4H4v16h6M9 12h12l-4-4m4 4-4 4',
  warn: 'M12 3 2 20h20zM12 9v4m0 3v.2',
  download: 'M12 3v12l-5-5m5 5 5-5M4 16v5h16v-5',
}
function icon(id) {
  return (
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (id === 'more' ? 4 : 1.7) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[id] +
    '"/></svg>'
  )
}
const products = [
  '云感降噪头戴耳机',
  '机械键盘 87 键 蓝牙双模 静音茶轴 附可替换键帽',
  '轻量无线鼠标',
  '便携蓝牙音箱',
  '磁吸无线充电器',
  '运动智能手表',
  '桌面阅读灯',
  '随行保温杯',
  '真无线蓝牙耳机',
  '多口扩展坞',
]
const categories = ['影音设备', '电脑外设', '数码配件', '生活家居']
const colors = ['雾银', '墨黑', '松绿', '浅杏', '海蓝']
const art = [
  '<path d="M21 59V45a29 29 0 0 1 58 0v14" stroke="#363d48" stroke-width="8" fill="none"/><path d="M23 37q27-42 54 0" fill="none" stroke="url(#g)" stroke-width="10"/><g transform="rotate(-14 26 64)"><rect x="13" y="44" width="27" height="39" rx="12" fill="#31373e"/><rect x="11" y="45" width="21" height="37" rx="10"/></g><g transform="rotate(14 74 64)"><rect x="60" y="44" width="27" height="39" rx="12" fill="#31373e"/><rect x="68" y="45" width="21" height="37" rx="10"/></g>',
  '<g transform="rotate(-16 50 50)"><rect x="6" y="31" width="88" height="44" rx="5" fill="#393d48"/><rect x="6" y="28" width="88" height="43" rx="5"/>' +
    Array.from(
      { length: 32 },
      (_, i) =>
        '<rect fill="#394047" rx="1" x="' +
        (10 + (i % 8) * 10.3) +
        '" y="' +
        (32 + Math.floor(i / 8) * 9.5) +
        '" width="8" height="7"/>',
    ).join('') +
    '</g>',
  '<g transform="rotate(30 50 50)"><rect x="27" y="14" width="46" height="72" rx="23"/><path d="M50 14v28" stroke="#474c52"/><rect x="47" y="28" width="6" height="14" rx="3" fill="#303338"/></g>',
  '<rect x="24" y="18" width="52" height="66" rx="16"/><circle cx="50" cy="60" r="19" fill="#353944"/><circle cx="50" cy="60" r="13"/><circle cx="50" cy="31" r="7" fill="#373d42"/>',
  '<path d="M50 60v40" stroke="#aaa" stroke-width="5"/><circle cx="50" cy="46" r="34"/><circle cx="50" cy="46" r="29" fill="#fafafa"/><circle cx="50" cy="46" r="20" fill="none" stroke="#bcc2cb" stroke-width="3"/>',
  '<rect x="34" y="5" width="32" height="90" rx="10"/><rect x="23" y="22" width="54" height="56" rx="16"/><rect x="27" y="26" width="46" height="48" rx="13" fill="#222832"/><circle cx="50" cy="50" r="16" fill="none" stroke="#87cfbf" stroke-width="4"/><path d="M50 38v12l8 4" stroke="white" fill="none" stroke-width="3"/>',
  '<path d="M35 82 25 31 59 23" stroke="#656979" stroke-width="5" fill="none"/><ellipse cx="35" cy="82" rx="23" ry="6"/><path d="M57 14q20-2 25 24L43 28Z"/>',
  '<rect x="32" y="22" width="36" height="65" rx="9"/><rect x="32" y="13" width="36" height="15" rx="5" fill="#484e52"/>',
  '<rect x="16" y="31" width="68" height="52" rx="20"/><path d="M16 49h68" stroke="#646c72" stroke-width="2"/><circle cx="50" cy="57" r="2" fill="#25a569"/>',
  '<g transform="rotate(-25 50 50)"><rect x="11" y="31" width="78" height="37" rx="6"/><path d="M17 58h14m6 0h14m6 0h13" stroke="#353b42" stroke-width="5"/></g>',
]
let serial = 0
function pic(p) {
  let k = p.i % 10,
    c = p.i % 5,
    id = 'g' + serial++,
    h = ['#929da9', '#494f58', '#487269', '#b18d70', '#507295'][c]
  return (
    '<svg class="pic" aria-hidden="true" viewBox="0 0 100 100" style="background:' +
    ['#ebeff4', '#e6e7eb', '#e1eee9', '#f5ebe1', '#e4edfa'][c] +
    '"><defs><linearGradient id="' +
    id +
    '"><stop stop-color="' +
    h +
    '"/><stop offset=".39" stop-color="' +
    (c ? '#bec6ca' : '#fafafa') +
    '"/><stop offset="1" stop-color="' +
    h +
    '"/></linearGradient></defs><ellipse cx="50" cy="86" rx="27" ry="3" fill="#273442" opacity=".12"/><g fill="url(#' +
    id +
    ')">' +
    art[k].replaceAll('#g', '#' + id) +
    '</g></svg>'
  )
}
function seed(area) {
  return Array.from({ length: 50 }, (_, i) => ({
    i,
    id: 'P-' + (1001 + i),
    name: products[i % 10] + ['', ' Pro', ' Air', ' S', ' Max'][Math.floor(i / 10)],
    cat: categories[[0, 1, 1, 0, 2, 2, 3, 3, 0, 2][i % 10]],
    price: [49.9, 329, 129, 259, 159, 899, 169, 89, 399, 219][i % 10] + Math.floor(i / 10) * 10,
    stock:
      area === 1 && i === 0
        ? 60
        : [12, 86, 0, 164, 32, 9, 51, 68, 22, 103][i % 10] + (i % 4) * Math.floor(i / 10),
    state: i % 9 === 6 ? '已停用' : i % 11 === 7 ? '草稿' : '已启用',
    owner: ['林夏', '杨舟', '陈可', '周然'][i % 4],
    date:
      i === 3 ? '—' : '2026-12-' + String(18 - (i % 16)).padStart(2, '0') + ' ' + (17 - (i % 8)) + ':26',
    version: i ? 1 : 7,
  }))
}
