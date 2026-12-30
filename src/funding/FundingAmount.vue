<!-- 후원자가 전액 또는 일부 금액을 선택할 때 남은 한도를 표시한다. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import WonInput from "../shared/WonInput.vue";
const props = defineProps<{ remaining: number; disabled: boolean }>();
defineEmits<{ reserve: [amount: number] }>();
// 택시 동승 인원과 무관하게 후원자가 현재 잔액에서 금액을 고른다.
// 다른 사람이 먼저 보낼 수 있어 예약을 확정할 때 DB에서 잔액을 다시 비교한다.
const amount = ref<number | null>(props.remaining);
const ok = computed(
  () =>
    amount.value !== null &&
    amount.value >= 1 &&
    amount.value <= props.remaining,
);
</script>
<template>
  <div class="fund">
    <label
      >이번에 후원할 금액 (원)
      <WonInput :max="remaining" v-model="amount" :disabled="disabled"
    /></label>
    <button type="button" :disabled="disabled" @click="amount = remaining">
      전액
    </button>
    <small>{{
      ok && amount !== null
        ? "예약 후 " +
          amount.toLocaleString("ko-KR") +
          "원을 직접 송금해 주세요. 송금 완료 표시 후 남은 금액은 다른 선배가 후원할 수 있습니다."
        : "1원부터 " +
          remaining.toLocaleString("ko-KR") +
          "원까지 입력해 주세요."
    }}</small>
    <button
      class="primary"
      :disabled="disabled || !ok"
      @click="ok && amount !== null && $emit('reserve', amount)"
    >
      후원하기
    </button>
  </div>
</template>
<style scoped>
.fund {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: end;
  margin-top: 14px;
}
.fund label,
.fund button {
  margin: 0;
}
.fund input {
  margin-bottom: 0;
  font-size: 1.15rem;
  font-weight: bold;
  color: #840024;
}
.fund small,
.fund .primary {
  grid-column: 1/-1;
}
</style>
