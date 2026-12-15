/**
 * ./server 入口：Node 侧能力。不依赖 Vue、DOM、Vite；纯服务端项目只需 Node。
 *
 * 阶段 2 提供模型加载与诊断，服务端在启动时用它拒绝错误的模型定义。
 * HTTP 装配（createAdminServer、七类 loader、Fastify 适配器）在阶段 6 加入。
 */
export { loadModel } from '../model/index'
export type { LoadModelOptions, ModuleImporter } from '../model/index'
export { formatDiagnostic } from '../core/diagnostic'
export type { PrepareResult } from '../core/prepare'
export type { AppConfig } from '../core/config'
export type { CompiledModel, CompiledResource, Diagnostic } from '../core/types'
