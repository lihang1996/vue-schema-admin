/**
 * 构建前检查：用 Vite 的模块执行器加载业务的配置与模型（与浏览器同一套解析与 TS 转换），再走 core 编译。
 * 基础定义与每个项目覆盖都编译一遍，切到任何项目都不会在浏览器里才发现错误。
 */
import { createServer, createServerModuleRunner } from 'vite'
import { loadModel } from '../model/index'
import type { PrepareResult } from '../core/prepare'

/**
 * @example
 * const result = await checkProject('/path/to/app')
 * if (!result.ok) process.exitCode = 1
 */
export async function checkProject(root: string): Promise<PrepareResult> {
  const server = await createServer({
    configFile: false,
    root,
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  const runner = createServerModuleRunner(server.environments.ssr, { hmr: false })
  try {
    return await loadModel({ root, importModule: (file) => runner.import(file), allProjects: true })
  } finally {
    await runner.close()
    await server.close()
  }
}
