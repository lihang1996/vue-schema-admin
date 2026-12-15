/**
 * 为业务项目生成 Vite 配置：Vue 插件、base、HTML 模板（业务项目不需要自己写 index.html）。
 */
import path from 'node:path'
import type { IncomingMessage } from 'node:http'
import vue from '@vitejs/plugin-vue'
import type { InlineConfig, Plugin, ViteDevServer } from 'vite'
import type { AppConfig } from '../core/config'

export interface HtmlInput {
  /** app/view/entry.tpl 的内容。 */
  readonly template: string
  /** 浏览器标签图标，data: URL。 */
  readonly favicon: string
  readonly config: AppConfig
}

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch)
}

/**
 * 用配置填充 HTML 模板。模板中只有 {{lang}}、{{title}}、{{favicon}} 三个占位符，出现未知占位符时抛错。
 *
 * @example
 * renderHtml({ template: '<title>{{title}}</title>', favicon: 'data:,', config }) // '<title>管理后台</title>'
 */
export function renderHtml(input: HtmlInput): string {
  const values: Readonly<Record<string, string>> = {
    lang: escapeHtml(input.config.locale),
    title: escapeHtml(input.config.title),
    favicon: escapeHtml(input.favicon),
  }
  return input.template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = values[key]
    if (value === undefined) throw new Error(`[vsa] HTML 模板含未知占位符 {{${key}}}，只支持 lang、title、favicon`)
    return value
  })
}

function wantsHtml(req: IncomingMessage): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  const url = req.url ?? '/'
  if (/\.[a-z0-9]+(\?|$)/i.test(url.split('?')[0] ?? '')) return false
  return (req.headers.accept ?? '').includes('text/html')
}

/**
 * HTML 插件：开发时对所有页面请求返回模板（单页应用回退），构建时把模板作为虚拟的 index.html 入口。
 */
export function htmlPlugin(root: string, html: () => string): Plugin {
  const entry = path.join(root, 'index.html')
  return {
    name: 'vsa:html',
    enforce: 'pre',
    resolveId(id) {
      return id === entry ? entry : null
    },
    load(id) {
      return id === entry ? html() : null
    },
    configureServer(server: ViteDevServer) {
      return () => {
        server.middlewares.use((req, res, next) => {
          if (!wantsHtml(req)) return next()
          server
            .transformIndexHtml(req.url ?? '/', html(), req.originalUrl)
            .then((page) => {
              res.statusCode = 200
              res.setHeader('Content-Type', 'text/html; charset=utf-8')
              res.end(page)
            })
            .catch(next)
        })
      }
    },
  }
}

export interface ViteConfigInput {
  readonly root: string
  readonly config: AppConfig
  readonly html: () => string
  readonly outDir?: string
}

/** 业务项目的完整 Vite 配置。不读取业务目录下的 vite.config.*，避免两份配置互相覆盖。 */
export function createViteConfig(input: ViteConfigInput): InlineConfig {
  return {
    configFile: false,
    root: input.root,
    base: input.config.base,
    appType: 'custom',
    plugins: [vue(), htmlPlugin(input.root, input.html)],
    resolve: { dedupe: ['vue', 'vue-router', 'element-plus'] },
    build: {
      outDir: input.outDir ?? path.join(input.root, 'dist'),
      emptyOutDir: true,
      rollupOptions: { input: path.join(input.root, 'index.html') },
    },
  }
}
