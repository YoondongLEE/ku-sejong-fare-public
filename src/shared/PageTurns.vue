<!-- 방명록에서 이동 가능한 쪽을 계산하고 선택한 위치를 부모에게 알린다. -->
<script setup lang="ts">
import { ChevronLeft, ChevronRight, ChevronDown } from "lucide-vue-next";
defineProps<{
  label: string;
  pages: number;
  pageCount?: number;
  pageLabel?: (page: number) => string | number;
}>();
const page = defineModel<number>({ required: true });
</script>
<template>
  <div
    class="turns"
    v-if="pages > 1"
    role="group"
    :aria-label="label + ' 넘기기'"
  >
    <button
      type="button"
      :disabled="page === 1"
      :aria-label="label + ' 이전 장'"
      @click="page--"
    >
      <ChevronLeft :size="17" />이전
    </button>
    <div class="jump">
      <select v-model.number="page" :aria-label="label + ' 페이지 선택'">
        <option v-for="n in pages" :key="n" :value="n">
          {{ pageLabel ? pageLabel(n) : n }} / {{ pageCount ?? pages }}
        </option>
      </select>
      <ChevronDown :size="15" aria-hidden="true" />
    </div>
    <button
      type="button"
      :disabled="page === pages"
      :aria-label="label + ' 다음 장'"
      @click="page++"
    >
      다음<ChevronRight :size="17" />
    </button>
    <span class="sr-only" aria-live="polite"><slot /></span>
  </div>
</template>
<style scoped>
.turns {
  margin-top: 26px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 20px;
}
.turns button,
.jump select {
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--ku);
  padding: 6px;
  font-size: 15px;
  gap: 4px;
}
.jump {
  display: flex;
  align-items: center;
  position: relative;
}
.jump select {
  appearance: none;
  border: 1px solid #c8baa6;
  border-radius: 5px;
  padding: 6px 32px 6px 15px;
  font-weight: 600;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}
.jump svg {
  pointer-events: none;
  position: absolute;
  right: 11px;
  color: var(--ku);
}
.turns button:disabled {
  color: #796d60;
  opacity: 0.75;
}
.turns button:enabled:hover,
.jump select:hover {
  background: #7900190a;
}
@media (max-width: 900px) {
  .turns {
    margin-top: 19px;
  }
}
</style>
