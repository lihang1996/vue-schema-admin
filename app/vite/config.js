const fs = require('fs')
const path = require('path')
const glob = require('glob')
const { pathToFileURL } = require('url')
const { name: packageName } = require('../../package.json')

// 开发服务地址，.tpl 里的脚本从这里加载
const DEV_SERVER_CONFIG = {
  HOST: '127.0.0.1',
  PORT: 9002,
}

const elpisRoot = path.resolve(__dirname, '../..')
const elpisPages = path.resolve(elpisRoot, './app/pages')

// 框架页面用到的第三方包，启动时一次预构建，避免首次打开页面时反复刷新
const RUNTIME_DEPS = ['vue-router', 'pinia', 'element-plus', 'element-plus/es/locale/lang/zh-cn', '@element-plus/icons-vue', 'axios', 'md5', 'moment', 'ajv', 'lodash']

// 取包名：element-plus/es/xx => element-plus，@element-plus/icons-vue 保持不变
const packageOf = (id) => id.split('/').slice(0, id.startsWith('@') ? 2 : 1).join('/')

// 页面里不用 import 就能直接用的变量
const GLOBALS = { Vue: ['vue', '*'], axios: 'axios', _: 'lodash' }

/** 收集 elpis 与业务的页面入口 entry.xx.js，同名时用业务的 */
function getEntries() {
  const entries = {}
  const businessPages = path.resolve(process.cwd(), './app/pages')
  for (const dir of [elpisPages, businessPages]) {
    glob.sync(path.resolve(dir, './**/entry.*.js')).forEach((file) => {
      entries[path.basename(file, '.js')] = file
    })
  }
  return entries
}

function getAlias() {
  // 业务扩展点：业务项目有这个文件就用，没有就用空模块
  const business = (file) => {
    const target = path.resolve(process.cwd(), './app/pages', file)
    return fs.existsSync(target) ? target : path.resolve(__dirname, './blank.js')
  }
  const vueRoot = path.dirname(require.resolve('vue/package.json'))

  const alias = {
    // dashboard 路由扩展
    $businessDashboardRouterConfig: business('dashboard/router.js'),
    // schema-view 组件扩展
    $businessComponentConfig: business('dashboard/complex-view/schema-view/components/component-config.js'),
    // schema-form 控件扩展
    $businessFormItemConfig: business('widgets/schema-form/form-item-config.js'),
    // schema-search-bar 控件扩展
    $businessSearchItemConfig: business('widgets/schema-search-bar/search-item-config.js'),

    $elpisPages: elpisPages,
    $elpisCommon: path.resolve(elpisPages, './common'),
    $elpisCurl: path.resolve(elpisPages, './common/curl.js'),
    $elpisUtils: path.resolve(elpisPages, './common/utils.js'),
    $elpisWidgets: path.resolve(elpisPages, './widgets'),
    $elpisHeaderContainer: path.resolve(elpisPages, './widgets/header-container/header-container.vue'),
    $elpisSiderContainer: path.resolve(elpisPages, './widgets/sider-container/sider-container.vue'),
    $elpisSchemaTable: path.resolve(elpisPages, './widgets/schema-table/schema-table.vue'),
    $elpisSchemaForm: path.resolve(elpisPages, './widgets/schema-form/schema-form.vue'),
    $elpisSchemaSearchBar: path.resolve(elpisPages, './widgets/schema-search-bar/schema-search-bar.vue'),
    $elpisStore: path.resolve(elpisPages, './store'),
    $elpisBoot: path.resolve(elpisPages, './boot.js'),
  }
  return [
    // 业务和框架必须共用同一份 vue；这一份带模板编译器，支持 template 字符串
    { find: /^vue$/, replacement: path.resolve(vueRoot, './dist/vue.esm-bundler.js') },
    ...Object.keys(alias).map((find) => ({ find, replacement: alias[find] })),
  ]
}

/** 页面源码：框架和业务的 app/pages。安装后框架自己也在 node_modules 里，所以要单独判断 */
function createPageFilter(normalizePath) {
  const dirs = [elpisPages, path.resolve(process.cwd(), './app/pages')].map((dir) => `${normalizePath(dir)}/`)
  return (id) => dirs.some((dir) => id.startsWith(dir))
}

/** 让业务页面用上框架自带的依赖，并给用到 _、axios、Vue 的页面自动补上 import */
function globalsPlugin({ transformWithOxc, isPage }) {
  const used = new RegExp(`(^|[^.\\w$])(${Object.keys(GLOBALS).join('|')})\\b`)
  return {
    name: 'elpis:globals',
    enforce: 'post',
    // 业务页面可以直接 import 框架自带的 element-plus、pinia 等；业务项目里找不到时，用框架自己的那份
    resolveId(source, importer) {
      return importer && RUNTIME_DEPS.some((dep) => packageOf(dep) === packageOf(source)) ? this.resolve(source, path.resolve(elpisRoot, './index.js')) : null
    },
    transform(code, id) {
      const [file, query = ''] = id.split('?')
      if (!isPage(file) || !/\.(js|vue)$/.test(file) || query.includes('type=style') || !used.test(code)) return null
      return transformWithOxc(code, id, { lang: 'js', inject: GLOBALS })
    },
  }
}

/** 读取业务的 app/vite.config.js，可以导出对象，也可以导出函数 */
async function loadBusinessConfig(command) {
  if (fs.existsSync(path.resolve(process.cwd(), './app/webpack.config.js'))) {
    console.warn('-- [build] app/webpack.config.js 不再生效，请改写成 app/vite.config.js --')
  }
  const file = path.resolve(process.cwd(), './app/vite.config.js')
  if (!fs.existsSync(file)) return {}
  const { default: config } = await import(pathToFileURL(file).href)
  return typeof config === 'function' ? config({ command }) : config
}

/**
 * 生成 vite 配置
 * @param {'serve' | 'build'} command 开发或打包
 */
async function createConfig(command) {
  const { mergeConfig, normalizePath, searchForWorkspaceRoot, transformWithOxc } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const root = process.cwd()
  const isPage = createPageFilter(normalizePath)

  // 包管理器没有把依赖提升到业务项目时，从 elpis 自己的依赖里找
  const include = RUNTIME_DEPS.map((dep) => {
    try {
      require.resolve(`${packageOf(dep)}/package.json`, { paths: [root] })
      return dep
    } catch (e) {
      return `${packageName} > ${dep}`
    }
  })

  const config = {
    root,
    configFile: false,
    // 页面由 koa 渲染，静态资源也由 koa 提供
    appType: 'custom',
    publicDir: false,
    base: command === 'build' ? '/dist/prod/' : '/',
    plugins: [vue(), globalsPlugin({ transformWithOxc, isPage })],
    resolve: {
      alias: getAlias(),
      extensions: ['.js', '.vue', '.less', '.css', '.mjs', '.json'],
    },
    optimizeDeps: { include, exclude: [packageName] },
    server: {
      host: DEV_SERVER_CONFIG.HOST,
      port: DEV_SERVER_CONFIG.PORT,
      strictPort: true,
      fs: { allow: [searchForWorkspaceRoot(root), elpisRoot, path.resolve(require.resolve('vue/package.json'), '../..')] },
    },
    build: {
      outDir: path.resolve(root, './app/public/dist/prod'),
      emptyOutDir: true,
      // 与 Element Plus 要求的最低浏览器版本一致
      target: ['chrome85', 'edge85', 'firefox79', 'safari14.1'],
      assetsInlineLimit: 300,
      chunkSizeWarningLimit: 2000,
      rolldownOptions: {
        input: getEntries(),
        output: {
          entryFileNames: 'js/[name]_[hash:8].bundle.js',
          chunkFileNames: 'js/[name]_[hash:8].bundle.js',
          assetFileNames: (asset) => (asset.names.some((item) => item.endsWith('.css')) ? 'css/[name]_[hash:8][extname]' : 'assets/[name]_[hash:8][extname]'),
          // 打包时去掉 console
          minify: { compress: { dropConsole: true }, mangle: true, codegen: true },
          /**
           * 按改动频率分包，更好地利用浏览器缓存
           * 1. vendor：第三方库，基本不改
           * 2. common：被多处引用的公共代码，改动较少
           * 3. 其余按页面拆分，经常改
           */
          codeSplitting: {
            groups: [
              { name: 'vendor', test: (id) => id.includes('node_modules') && !isPage(id.split('?')[0]), priority: 20 },
              { name: 'common', test: (id) => isPage(id.split('?')[0]) && /[\\/](common|widgets)[\\/]/.test(id), minShareCount: 2, priority: 10 },
            ],
          },
        },
      },
    },
  }
  const merged = mergeConfig(config, await loadBusinessConfig(command))
  // 页面在 koa 的端口上打开，脚本、图片都要带上开发服务的完整地址
  merged.server.origin ??= `http://${merged.server.host}:${merged.server.port}`
  return merged
}

module.exports = { createConfig, getEntries }
