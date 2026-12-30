<!-- 실제 이체 금액을 확인한 후에만 송금 완료 이벤트를 보낸다. -->
<script setup lang="ts">
import { ref } from "vue";
import TransferAmount from "./TransferAmount.vue";
import { demo } from "../api";

defineProps<{ amount: number; label: string }>();
const emit = defineEmits<{ confirm: [] }>();
const dialog = ref<HTMLDialogElement>();

// 확인한 송금 건을 상위 화면에 알린다.
function finish() {
  if (!dialog.value?.open) return;
  dialog.value.close();
  emit("confirm");
}
</script>

<template>
  <button
    type="button"
    class="primary"
    aria-haspopup="dialog"
    @click="dialog?.showModal()"
  >
    송금 완료 표시
  </button>
  <dialog ref="dialog" aria-label="송금 완료 확인">
    <div class="stack">
      <h2>송금 완료 확인</h2>
      <p>{{ label }}</p>
      <TransferAmount :amount="amount" />
      <p v-if="demo">가상 송금을 완료했나요? 실제로 송금하지 마세요.</p>
      <p v-else>
        은행 앱에서 위 금액을 전액 이체하셨나요? 이 버튼은 송금 사실만
        기록합니다. 완료 후에는 계좌를 다시 볼 수 없습니다.
      </p>
      <button type="button" autofocus @click="dialog?.close()">돌아가기</button>
      <button type="button" class="primary" @click="finish">
        {{ demo ? "가상 송금 완료" : "네, 전액 송금했습니다" }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(92vw, 420px);
  max-height: 92dvh;
  padding: clamp(18px, 5vw, 28px);
  border-radius: 12px;
  color: var(--ink);
  background: var(--paper);
  text-align: center;
}
dialog::backdrop {
  background: rgb(0 0 0 / 60%);
}
dialog h2 + p {
  margin-top: -12px;
}
dialog p {
  font-size: 16px;
  text-wrap: balance;
}
dialog button {
  width: 100%;
  padding: 12px;
}
dialog button:not(.primary) {
  border: 1px solid var(--control-line);
  color: var(--ink);
}
</style>
