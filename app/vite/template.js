const fs = require('fs')
const path = require('path')

const template = path.resolve(__dirname, '../view/entry.tpl')

/**
 * 把页面需要的标签写进模板，生成 koa 渲染用的 app/public/dist/entry.xx.tpl
 * @param {Record<string, string[]>} pages 入口名 => 要插入 head 的标签
 */
module.exports = (pages) => {
  const dist = path.resolve(process.cwd(), './app/public/dist')
  fs.mkdirSync(dist, { recursive: true })
  // 删掉已经不存在的页面留下的模板
  fs.readdirSync(dist).filter((file) => /^entry\..+\.tpl$/.test(file)).forEach((file) => fs.rmSync(path.join(dist, file)))

  const html = fs.readFileSync(template, 'utf8')
  for (const name of Object.keys(pages)) {
    fs.writeFileSync(path.join(dist, `${name}.tpl`), html.replace('</head>', () => `${pages[name].join('\n')}\n</head>`))
  }
}
