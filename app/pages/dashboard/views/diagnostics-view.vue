<script setup lang="ts">
import type { Diagnostic } from '../../../../core/types'
import BrandMark from '../../widgets/layout/brand-mark.vue'

/** 模型或接线有错时替代整个后台显示：逐条列出文件、字段路径、说明与修复方法。 */
const props = defineProps<{ diagnostics: readonly Diagnostic[]; title: string }>()
</script>

<template>
  <main class="vsa-diag">
    <div class="vsa-diag__card" role="alert">
      <header class="vsa-diag__head">
        <BrandMark :size="32" tone="ink" :label="props.title" />
        <div>
          <h1 class="vsa-diag__title">后台没有启动：发现 {{ props.diagnostics.length }} 处定义错误</h1>
          <!-- 控件与面板在入口里注册，vsa check 不加载入口，这类问题只能在这里报告；不要说成“同样的检查”。 -->
          <p class="vsa-diag__lead">修正下列位置后页面会自动刷新。模型与配置的错误可以用 <code>npx vsa check</code> 在终端提前发现；控件与面板的注册只在页面启动时检查。</p>
        </div>
      </header>
      <ol class="vsa-diag__list">
        <li v-for="(d, index) in props.diagnostics" :key="index" class="vsa-diag__item">
          <div class="vsa-diag__where">
            <span class="vsa-num">{{ d.file }}</span>
            <template v-if="d.path"> › <span class="vsa-num vsa-diag__path">{{ d.path }}</span></template>
            <span class="vsa-diag__code vsa-num">{{ d.code }}</span>
          </div>
          <div class="vsa-diag__message">{{ d.message }}</div>
          <div v-if="d.candidates.length" class="vsa-diag__hint">你是不是想写：<strong>{{ d.candidates.join('、') }}</strong></div>
          <div class="vsa-diag__hint">修复：{{ d.hint }}</div>
        </li>
      </ol>
    </div>
  </main>
</template>

<style scoped>
.vsa-diag {
  min-height: 100vh;
  padding: 48px 24px;
  display: flex;
  justify-content: center;
  align-items: flex-start;
}

.vsa-diag__card {
  width: min(880px, 100%);
  background: var(--vsa-surface);
  border-radius: var(--vsa-radius-overlay);
  padding: 32px;
  box-shadow: 0 1px 0 var(--vsa-divider);
}

.vsa-diag__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.vsa-diag__title {
  margin: 2px 0 6px;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.3;
}

.vsa-diag__lead {
  margin: 0;
  color: var(--vsa-text-2);
  font-size: 13px;
}

.vsa-diag__lead code {
  font-family: var(--vsa-font-num);
  background: var(--vsa-sunken);
  border-radius: 6px;
  padding: 1px 6px;
  color: var(--vsa-text);
}

.vsa-diag__list {
  list-style: none;
  margin: 24px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vsa-diag__item {
  padding: 16px 18px;
  border-radius: var(--vsa-radius-input);
  background: var(--vsa-bg);
  border-left: 3px solid var(--vsa-danger);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}

.vsa-diag__where {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
  font-weight: 600;
}

.vsa-diag__path {
  color: var(--vsa-danger);
}

.vsa-diag__code {
  margin-left: auto;
  font-size: 12px;
  font-weight: 400;
  color: var(--vsa-text-2);
}

.vsa-diag__message {
  font-size: 14px;
}

.vsa-diag__hint {
  color: var(--vsa-text-2);
}

.vsa-diag__hint strong {
  color: var(--vsa-text);
}
</style>
