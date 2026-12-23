// @ts-check
/**
 * 依赖方向（technical-design.md §4）：
 * - core/、config/、index.ts：零运行时依赖，不得引入 Vue、Node、Vite、服务端或浏览器侧代码。
 * - app/pages/：浏览器侧，不得引入 Node 内置模块、服务端、构建链。
 * - model/、server/：Node 侧，不得引入 Vue、Element Plus、Vite 与浏览器侧代码。
 */
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import vue from 'eslint-plugin-vue'

const UI = ['vue', 'vue-router', 'element-plus', 'element-plus/*', '@vitejs/*']
const NODE = ['node:*', 'fs', 'path', 'url', 'http']
const pattern = (group, message) => ({ group, message })

export default tseslint.config(
  // docs/ 只有文档与阶段 1 的静态设计原型（HTML 加跨文件共享全局变量的脚本，不是框架源码，也不参与构建）；
  // test/fixtures、test/consumers 是消费测试用的业务样例，按各自的方式验证。
  { ignores: ['dist/**', 'node_modules/**', 'docs/**', 'test/fixtures/**', 'test/consumers/**', 'coverage/**', 'artifacts/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-closing-bracket-newline': 'off',
    },
  },
  {
    files: ['core/**', 'config/**', 'index.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        pattern([...UI, ...NODE, 'vite', 'fastify'], '纯核心不得依赖运行库或 Node'),
        pattern(['**/app/**', '**/server/**', '**/build/**', '**/model/**'], '纯核心不得依赖上层目录'),
      ] }],
    },
  },
  {
    files: ['app/pages/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        pattern([...NODE, 'vite', 'fastify'], '浏览器侧不得引入 Node、Vite 或服务端库'),
        pattern(['**/server/**', '**/build/**', '**/model/**'], '浏览器侧不得引入服务端或构建链'),
      ] }],
    },
  },
  {
    files: ['model/**', 'server/**', 'app/controller/**', 'app/service/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        pattern([...UI, 'vite'], 'Node 侧不得引入 Vue、Element Plus 或 Vite'),
        pattern(['**/app/pages/**', '**/build/**'], 'Node 侧不得引入浏览器侧或构建链'),
      ] }],
    },
  },
)
