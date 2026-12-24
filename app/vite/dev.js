// 本地开发：启动 vite 开发服务
const path = require('path')
const { createConfig, getEntries } = require('./config')
const writeTemplates = require('./template')

module.exports = async () => {
  // elpis 用 NODE_ENV 区分 local / beta / production，vite 会改写它，启动后还原
  const nodeEnv = process.env.NODE_ENV
  let server
  try {
    const { createServer, normalizePath } = await import('vite')
    server = await createServer(await createConfig('serve'))
    await server.listen()

    const { root, server: { origin } } = server.config
    const pages = {}
    const entries = getEntries()
    for (const name of Object.keys(entries)) {
      const relative = normalizePath(path.relative(root, entries[name]))
      // 业务页面在项目目录里，框架页面可能在目录外，要走 /@fs/
      const url = relative.startsWith('..') ? path.posix.join('/@fs/', normalizePath(entries[name])) : `/${relative}`
      pages[name] = ['/@vite/client', url].map((src) => `<script type="module" src="${origin}${src}"></script>`)
    }
    writeTemplates(pages)
    console.log(`-- [build] vite dev server: ${origin} --`)
    return server
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = nodeEnv
  }
}
