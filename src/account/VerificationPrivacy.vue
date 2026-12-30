<!-- 학적 증빙 처리에 관한 상세 안내를 별도 창에서 보여 준다. -->
<script setup lang="ts">
import type { SiteState } from "../models";
import { onMounted, ref } from "vue";
import { X } from "lucide-vue-next";
import Info from "../shared/Info.vue";

defineProps<{ m: SiteState }>();
defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      aria-labelledby="privacy-title"
      @close="$emit('close')"
    >
      <div class="between">
        <h2 id="privacy-title">개인정보 처리 안내</h2>
        <button type="button" aria-label="안내 닫기" @click="dialog?.close()">
          <X :size="22" />
        </button>
      </div>
      <div class="stack" tabindex="0">
        <Info view="privacy" :m="m" />
      </div>
      <button class="primary" type="button" @click="dialog?.close()">
        닫기
      </button>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog[open] {
  display: flex;
  flex-direction: column;
  width: min(92vw, 660px);
  max-height: 90dvh;
  border-radius: 6px;
  background: var(--paper);
  color: var(--ink);
}
.between {
  padding: 8px 12px 8px 20px;
  border-bottom: 1px solid var(--line);
}
.between button {
  color: var(--ink);
  min-width: 44px;
}
.stack {
  overflow-y: auto;
  overscroll-behavior: contain;
  gap: 0;
}
.stack :deep(section) {
  border: none;
  padding: 20px;
}
.stack :deep(p) {
  font-size: 15px;
}
.primary {
  margin: 12px 20px;
}
</style>
