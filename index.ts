/**
 * 根入口：资源定义、编译、场景计划、规则与诊断。零运行时依赖，可在浏览器、Node 与测试中运行。
 */
export { defineProject, defineResource, defineView } from './core/define'
export { compileModel } from './core/compile'
export { formatDiagnostic } from './core/diagnostic'
export { defineConfig } from './core/config'
export { validateDraft as validateForm } from './core/form'
export { checkValue } from './core/rules'
export { formatMinorUnits, parseMinorUnits } from './core/format'
export type { RuleCode, RuleError } from './core/rules'
export type { AppConfig, UserConfig } from './core/config'
export type {
  ActionDef,
  ActionPatch,
  ActionScope,
  BooleanField,
  CompileOptions,
  CompileResult,
  CompiledAction,
  CompiledColumn,
  CompiledModel,
  CompiledResource,
  CompiledView,
  ControlKey,
  CreateMode,
  DateTimeField,
  DetailGroup,
  DetailProjection,
  Diagnostic,
  DiagnosticCode,
  EditMode,
  EnumField,
  EnumOption,
  FieldDef,
  FieldKind,
  FieldMove,
  FieldPatch,
  FieldRules,
  FilterOp,
  FilterPlanItem,
  FilterProjection,
  FormPlan,
  FormPlanItem,
  FormProjection,
  IdField,
  IntegerField,
  ListProjection,
  MenuDef,
  MenuIcon,
  ModelEntry,
  MoneyField,
  ProjectDef,
  ResourceDef,
  ScenePlan,
  TextField,
  Tone,
  ViewColumnDef,
  ViewDef,
} from './core/types'
