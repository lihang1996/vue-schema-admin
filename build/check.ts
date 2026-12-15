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
  // createServer 会在 NODE_ENV 未设置时把它写成 development，并留在整个进程里；
  // 随后的 vsa build 就会产出开发版（带 Vue 警告与源文件绝对路径）。检查结束后恢复原值。
  const nodeEnv = process.env['NODE_ENV']
  try {
    return await check(root)
  } finally {
    if (nodeEnv === undefined) delete process.env['NODE_ENV']
    else process.env['NODE_ENV'] = nodeEnv
  }
}

async function check(root: string): Promise<PrepareResult> {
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
