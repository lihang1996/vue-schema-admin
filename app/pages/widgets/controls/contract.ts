/**
 * 控件契约（technical-design §12.2）。内置控件与业务注册的自定义控件使用同一组属性与事件：
 * 接收 value、disabled、readonly、required、invalid 等，只发出 update:value 与 blur；控件只更新草稿，无权保存。
 */
import type { EnumOption, FieldDef, FilterOp } from '../../../../core/types'

export interface ControlProps {
  /** 输入元素的 id，label 的 for 指向它。 */
  readonly id: string
  readonly field: FieldDef
  readonly value: unknown
  /** form：新增与编辑；filter：筛选栏（开关为「不限 / 是 / 否」，时间为日历日期）。 */
  readonly mode: 'form' | 'filter'
  readonly op?: FilterOp | undefined
  readonly disabled?: boolean | undefined
  readonly readonly?: boolean | undefined
  readonly required?: boolean | undefined
  readonly invalid?: boolean | undefined
  /** 错误与说明文字的 id，写进 aria-describedby。 */
  readonly describedby?: string | undefined
  /** 远程候选；null 表示使用字段的静态选项。 */
  readonly options?: readonly EnumOption[] | null | undefined
  /** 候选加载中。 */
  readonly busy?: boolean | undefined
  /** 候选加载失败的提示；有值时控件显示重试入口，不把失败显示成「没有候选项」。 */
  readonly loadError?: string | null | undefined
  /** 区域与业务时区（来自配置）：需要按本地习惯显示的控件可以用，内置控件用 timeZone 换算日期。 */
  readonly locale: string
  readonly timeZone: string
  /** 当前工作区 id；没有工作区时为 null。候选值按工作区取数的控件可以用它拼请求参数。 */
  readonly workspace: string | null
}

export interface ControlEmits {
  (event: 'update:value', value: unknown): void
  /**
   * blur：离开控件；retry：用户要求重新加载候选。
   * 内置表单在提交时统一校验，目前不监听 blur；它是控件契约的一部分，自定义控件照常发出即可。
   */
  (event: 'blur' | 'retry'): void
}
