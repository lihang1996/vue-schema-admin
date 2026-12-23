<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { trapFocus, type FocusTrap } from './focus'

/**
 * 抽屉与对话框（ui-design.md §6）：抽屉宽 620、距视口 12 浮起；对话框宽 540 居中；窄屏都全屏。
 * 渲染在实例根节点内（不挂 body、不改宿主滚动）；关闭时焦点回到触发元素。
 * 组件只发出 close 请求，是否真的关闭（例如有未保存更改时先确认）由父组件决定。
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    kind?: 'drawer' | 'dialog'
    title: string
    /** 标题上方的小字，例如「P-1001 · 版本 7」。 */
    eyebrow?: string | null
    /** 提交中：不响应关闭请求。 */
    busy?: boolean
    initialFocus?: string
  }>(),
  { kind: 'drawer', eyebrow: null, busy: false, initialFocus: '' },
)
const emit = defineEmits<{ close: [] }>()

const panel = ref<HTMLElement | null>(null)
const titleId = useId()
let trap: FocusTrap | null = null

function requestClose(): void {
  if (!props.busy) emit('close')
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      await nextTick()
      if (panel.value && !trap) trap = trapFocus(panel.value, requestClose, props.initialFocus || undefined)
    } else {
      trap?.release()
      trap = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  trap?.release()
  trap = null
})

/** 内容异步就绪后（例如编辑抽屉读完记录）把焦点移到第一个可编辑项；用户已在别处时不打扰。 */
function focusInitial(): void {
  const el = panel.value
  if (!el) return
  const active = el.ownerDocument.activeElement
  if (active && active !== el && el.contains(active) && !active.matches('.vsa-overlay__close')) return
  el.querySelector<HTMLElement>('[data-autofocus], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])')?.focus()
}

defineExpose({ focusInitial })
</script>

<template>
  <div v-if="props.open" class="vsa-overlay" :class="`vsa-overlay--${props.kind}`">
    <!-- 遮罩不响应点击：关闭只走关闭按钮与 Esc，避免误触丢失输入。 -->
    <div class="vsa-overlay__scrim" aria-hidden="true" />
    <section
      ref="panel"
      class="vsa-overlay__panel"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-busy="props.busy || undefined"
      tabindex="-1"
    >
      <header class="vsa-overlay__head">
        <div class="vsa-overlay__titles">
          <span v-if="props.eyebrow" class="vsa-overlay__eyebrow vsa-num">{{ props.eyebrow }}</span>
          <h2 :id="titleId" class="vsa-overlay__title">{{ props.title }}</h2>
        </div>
        <button type="button" class="vsa-overlay__close" aria-label="关闭" :disabled="props.busy" @click="requestClose">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </header>
      <slot name="nav" />
      <div class="vsa-overlay__body">
        <slot />
      </div>
      <footer v-if="$slots['footer']" class="vsa-overlay__foot">
        <slot name="footer" />
      </footer>
    </section>
  </div>
</template>

<style scoped>
.vsa-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
}

.vsa-overlay__scrim {
  position: absolute;
  inset: 0;
  background: var(--vsa-scrim);
  animation: vsa-fade 180ms ease-out;
}

.vsa-overlay__panel {
  position: absolute;
  display: flex;
  flex-direction: column;
  background: var(--vsa-surface);
  color: var(--vsa-text);
  border-radius: var(--vsa-radius-overlay);
  box-shadow: var(--vsa-shadow-overlay);
  overflow: hidden;
  outline: none;
}

.vsa-overlay--drawer .vsa-overlay__panel {
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: 620px;
  max-width: calc(100% - 24px);
  animation: vsa-slide 200ms ease-out;
}

.vsa-overlay--dialog .vsa-overlay__panel {
  top: 50%;
  left: 50%;
  width: 540px;
  max-width: calc(100% - 32px);
  max-height: calc(100% - 64px);
  transform: translate(-50%, -50%);
  animation: vsa-fade 180ms ease-out;
}

.vsa-overlay__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 28px 32px 16px;
}

.vsa-overlay--dialog .vsa-overlay__head {
  padding: 24px 28px 12px;
}

.vsa-overlay__titles {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.vsa-overlay__eyebrow {
  font-size: 12px;
  color: var(--vsa-text-2);
}

.vsa-overlay__title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.vsa-overlay__close {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 18px;
  background: var(--vsa-bg);
  color: var(--vsa-text-2);
  cursor: pointer;
}

.vsa-overlay__close:hover {
  color: var(--vsa-text);
}

.vsa-overlay__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 4px 32px 24px;
}

.vsa-overlay--dialog .vsa-overlay__body {
  padding: 4px 28px 20px;
}

.vsa-overlay__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 32px;
  border-top: 1px solid var(--vsa-sunken);
}

.vsa-overlay--dialog .vsa-overlay__foot {
  justify-content: flex-end;
  padding: 16px 28px 20px;
  border-top: 0;
}

@keyframes vsa-fade {
  from {
    opacity: 0;
  }
}

@keyframes vsa-slide {
  from {
    transform: translateX(24px);
    opacity: 0;
  }
}

@keyframes vsa-rise {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .vsa-overlay__scrim,
  .vsa-overlay__panel {
    animation: none !important;
  }
}

@media (max-width: 767px) {
  .vsa-overlay__close {
    width: 44px;
    height: 44px;
    border-radius: 50%;
  }

  .vsa-overlay__foot {
    flex-wrap: wrap;
  }

  /* 手机：抽屉铺满屏幕；对话框改为底部弹出，拇指够得到按钮，也看得到背后的页面。 */
  .vsa-overlay--drawer .vsa-overlay__panel {
    inset: 0;
    width: 100%;
    max-width: none;
    border-radius: 0;
  }

  .vsa-overlay--dialog .vsa-overlay__panel {
    top: auto;
    right: 0;
    bottom: 0;
    left: 0;
    width: 100%;
    max-width: none;
    max-height: 85%;
    border-radius: var(--vsa-radius-overlay) var(--vsa-radius-overlay) 0 0;
    transform: none;
    animation: vsa-rise 200ms ease-out;
  }

  .vsa-overlay__head,
  .vsa-overlay--dialog .vsa-overlay__head {
    padding: 20px 16px 12px;
  }

  .vsa-overlay__body,
  .vsa-overlay--dialog .vsa-overlay__body {
    padding: 4px 16px 20px;
  }

  .vsa-overlay__foot,
  .vsa-overlay--dialog .vsa-overlay__foot {
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  }
}
</style>
