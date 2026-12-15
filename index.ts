/**
 * 根入口：资源定义、编译与诊断。零运行时依赖，可在浏览器、Node 与测试中运行。
 */
export { defineResource } from './core/define'
export { compileModel } from './core/compile'
export { formatDiagnostic } from './core/diagnostic'
export { defineConfig } from './core/config'
export type { AppConfig, UserConfig } from './core/config'
export type {
  BooleanField,
  CompileResult,
  CompiledColumn,
  CompiledModel,
  CompiledResource,
  DateTimeField,
  Diagnostic,
  DiagnosticCode,
  EnumField,
  EnumOption,
  FieldDef,
  FieldKind,
  IdField,
  IntegerField,
  ListProjection,
  MenuDef,
  MenuIcon,
  ModelEntry,
  MoneyField,
  ResourceDef,
  TextField,
  Tone,
} from './core/types'
