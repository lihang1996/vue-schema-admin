import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue()],
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/fixtures/**', 'test/consumers/**', 'node_modules/**'],
    // Element Plus 的组件会导入 CSS，交给 Vite 处理而不是 Node 直接加载。
    server: { deps: { inline: ['element-plus'] } },
  },
})
