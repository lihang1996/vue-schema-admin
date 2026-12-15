/**
 * 框架自身的库构建（不是业务项目的配置；业务项目的配置由 build/config.ts 生成）。
 * 四个入口：index（纯核心）、pages（浏览器）、server（Node）、cli（vsa 命令实现），外加一份 style.css。
 * 所有可选运行库都保持外部引用，由业务项目自己安装。
 */
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const EXTERNAL = /^(vue|vue-router|element-plus|vite|@vitejs\/plugin-vue|fastify)(\/|$)/

export default defineConfig({
  plugins: [vue()],
  build: {
    target: 'es2022',
    minify: false,
    sourcemap: false,
    cssCodeSplit: false,
    emptyOutDir: true,
    lib: {
      entry: {
        index: fileURLToPath(new URL('./index.ts', import.meta.url)),
        pages: fileURLToPath(new URL('./app/pages/index.ts', import.meta.url)),
        server: fileURLToPath(new URL('./server/index.ts', import.meta.url)),
        cli: fileURLToPath(new URL('./build/index.ts', import.meta.url)),
      },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
      cssFileName: 'style',
    },
    rollupOptions: {
      external: (id) => id.startsWith('node:') || EXTERNAL.test(id),
      output: { chunkFileNames: 'chunks/[name]-[hash].js' },
    },
  },
})
