// 生产打包：输出到 app/public/dist/prod，并生成对应的 .tpl
const { createConfig } = require('./config')
const writeTemplates = require('./template')

module.exports = async () => {
  // elpis 用 NODE_ENV 区分 local / beta / production，打包一律按生产模式，结束后还原
  const nodeEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    const { build } = await import('vite')
    const config = await createConfig('build')
    const { output } = await build(config)

    const chunks = new Map(output.filter((item) => item.type === 'chunk').map((chunk) => [chunk.fileName, chunk]))
    // 收集入口直接依赖的脚本与样式，被依赖的排在前面
    const collect = (fileName, files = { js: new Set(), css: new Set() }) => {
      const chunk = chunks.get(fileName)
      if (!chunk || files.js.has(fileName)) return files
      files.js.add(fileName)
      chunk.imports.forEach((item) => collect(item, files))
      chunk.viteMetadata?.importedCss.forEach((item) => files.css.add(item))
      return files
    }

    const pages = {}
    for (const chunk of chunks.values()) {
      if (!chunk.isEntry) continue
      const { js, css } = collect(chunk.fileName)
      js.delete(chunk.fileName)
      pages[chunk.name] = [
        `<script type="module" crossorigin src="${config.base}${chunk.fileName}"></script>`,
        ...[...js].map((file) => `<link rel="modulepreload" crossorigin href="${config.base}${file}">`),
        ...[...css].map((file) => `<link rel="stylesheet" crossorigin href="${config.base}${file}">`),
      ]
    }
    writeTemplates(pages)
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = nodeEnv
  }
}
