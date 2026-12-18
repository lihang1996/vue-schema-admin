import { createDiagnostic } from '../../../core/diagnostic'
import type { CompiledModel, Diagnostic } from '../../../core/types'
import type { DataProvider } from '../provider'
import type { ControlRegistry } from '../widgets/controls/registry'

/**
 * 接线检查：模型引用的自定义控件已注册、远程候选字段在 provider 中有加载函数。
 * 与模型错误同格式，挂载诊断页并打印到控制台。
 */
export function checkWiring(model: CompiledModel, controls: ControlRegistry, providers: ReadonlyMap<string, DataProvider>, panels: ReadonlyMap<string, unknown> = new Map()): Diagnostic[] {
  const out: Diagnostic[] = []
  const panelMissing = (key: string, file: string, path: string, what: string) =>
    out.push(
      createDiagnostic({
        code: 'VSA_E_PANEL_NOT_FOUND',
        file,
        path,
        message: `${what}的面板 "${key}" 没有注册`,
        hint: `在 createAdminApp({ panels: { '${key}': 组件 } }) 中注册`,
        near: { value: key, options: [...panels.keys()] },
      }),
    )
  for (const resource of model.resources) {
    if (resource.aside !== null && !panels.has(resource.aside)) panelMissing(resource.aside, resource.sources['$resource']?.['aside'] ?? resource.file, 'aside', '详情侧列')
    resource.actions.forEach((action, index) => {
      if (action.panel !== null && !panels.has(action.panel)) panelMissing(action.panel, resource.sources[`action:${action.id}`]?.['panel'] ?? resource.file, `actions[${index}].panel`, `动作「${action.label}」`)
    })
    resource.fields.forEach((field, index) => {
      const control = field.form === false ? undefined : field.form?.control
      if (control !== undefined && !controls.has(control)) {
        out.push(
          createDiagnostic({
            code: 'VSA_E_CONTROL_NOT_FOUND',
            file: resource.sources[field.id]?.['form'] ?? resource.file,
            path: `fields[${index}].form.control`,
            message: `控件 "${control}" 没有注册`,
            hint: `在 createAdminApp({ controls: { '${control}': 组件 } }) 中注册，或删掉 form.control 使用内置控件`,
          }),
        )
      }
      if (field.kind === 'enum' && field.source === 'provider') {
        const loader = providers.get(resource.provider)?.options?.[field.id]
        if (typeof loader !== 'function') {
          out.push(
            createDiagnostic({
              code: 'VSA_E_PROVIDER_INVALID',
              file: `app/api/${resource.provider}.ts`,
              path: `options.${field.id}`,
              message: `字段 ${resource.id}.${field.id} 的候选来自数据提供器，但 options.${field.id} 没有实现`,
              hint: `在 app/api/${resource.provider}.ts 的默认导出中加 options: { ${field.id}: async (deps, ctx) => [{ value, label }] }`,
            }),
          )
        }
      }
    })
  }
  return out
}
