/**
 * 弹层焦点管理（ui-design.md §11）：打开时焦点进入第一个可编辑项（没有则进入面板），Tab 在面板内循环，
 * Esc 请求关闭，关闭后焦点回到触发元素。监听只挂在面板元素上，不挂 document，卸载后无残留。
 */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[inert]') && el.getAttribute('aria-hidden') !== 'true')
}

export interface FocusTrap {
  release(): void
}

/**
 * @param root 面板元素
 * @param onEscape Esc 时调用
 * @param initial 首个聚焦元素的选择器；默认取正文里第一个可编辑项
 */
export function trapFocus(root: HTMLElement, onEscape: () => void, initial?: string): FocusTrap {
  const trigger = root.ownerDocument.activeElement instanceof HTMLElement ? root.ownerDocument.activeElement : null

  function keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onEscape()
      return
    }
    if (event.key !== 'Tab') return
    const items = focusables(root)
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) {
      event.preventDefault()
      root.focus()
      return
    }
    const active = root.ownerDocument.activeElement
    if (event.shiftKey && (active === first || active === root)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  root.addEventListener('keydown', keydown)
  const target =
    (initial ? root.querySelector<HTMLElement>(initial) : null) ??
    root.querySelector<HTMLElement>('[data-autofocus]') ??
    focusables(root).find((el) => el.matches('input, select, textarea')) ??
    root
  target.focus()

  return {
    release(): void {
      root.removeEventListener('keydown', keydown)
      // 不滚动：触发按钮常在表格固定列里，普通 focus() 会把横向滚动的表格拖到按钮的原始位置。
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    },
  }
}
