<script setup lang="ts">
import { inject } from 'vue'
import { PANEL_HOST } from '../../common/use-panel'

/**
 * 面板的底部按钮区：在动作对话框里传送到对话框底栏（仍在实例根节点内），在详情侧列里原地渲染。
 *
 * @example
 * <PanelFooter>
 *   <button class="vsa-btn vsa-btn--quiet" @click="panel.close()">取消</button>
 *   <button class="vsa-btn vsa-btn--primary" @click="submit">确认减少 3 件</button>
 * </PanelFooter>
 */
const host = inject(PANEL_HOST, null)
</script>

<template>
  <Teleport v-if="host?.footer.value" defer :to="host.footer.value">
    <slot />
  </Teleport>
  <div v-else class="vsa-panel-foot"><slot /></div>
</template>

<style scoped>
.vsa-panel-foot {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 16px;
}
</style>
