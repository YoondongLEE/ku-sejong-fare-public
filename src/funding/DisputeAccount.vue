<!-- 신고 건의 계좌를 요청할 때만 조회하고 화면에서 벗어나면 숨긴다. -->
<script setup lang="ts">
import { useSensitivePreview } from "../shared/useSensitivePreview";
import { ref } from "vue";
import { api } from "../api";
const props = defineProps<{ id: number; rid: string }>();
const account = ref<{ bank: string; number: string; holder?: string }>();
const loading = ref(false);
const failed = ref(false);
let generation = 0;
let timer: number | undefined;

// 화면에 보관 중인 계좌 값을 즉시 제거한다.
function hide() {
  generation++;
  window.clearTimeout(timer);
  loading.value = false;
  account.value = undefined;
}

// 대상 신고에 대한 열람 요청이 허용된 뒤에만 계좌를 표시한다.
async function reveal() {
  if (loading.value || account.value) return;
  const current = ++generation;
  failed.value = false;
  loading.value = true;
  try {
    const result = await api("disputeAccount", {
      id: props.id,
      rid: props.rid,
    });
    if (current !== generation || document.hidden) return;
    if (!result.bank || !result.number) throw Error();
    account.value = {
      bank: result.bank,
      number: result.number,
      holder: result.holder,
    };
    timer = window.setTimeout(hide, 30000);
  } catch {
    if (current === generation) failed.value = true;
  } finally {
    if (current === generation) loading.value = false;
  }
}
useSensitivePreview(hide);
</script>
<template>
  <div class="dispute-account">
    <template v-if="account">
      <small>신청자가 등록한 수령 계좌 · 30초 후 자동 숨김</small>
      <strong>{{ account.bank }} {{ account.number }}</strong>
      <span
        >예금주 · {{ account.holder || "기존 동의 범위에 포함되지 않음" }}</span
      >
      <button type="button" @click="hide">계좌 숨기기</button>
    </template>
    <template v-else>
      <small
        >열람한 운영자와 시각이 기록됩니다. 신고 확인에만 사용해 주세요.</small
      >
      <button type="button" :disabled="loading" @click="reveal">
        {{ loading ? "확인 중…" : "등록 계좌 확인" }}
      </button>
      <small v-if="failed" role="alert"
        >계좌를 열 수 없습니다. 새로고침 후 신고 상태와 열람 권한을 확인해
        주세요.</small
      >
    </template>
  </div>
</template>
<style scoped>
.dispute-account {
  border-block: 1px solid #d8d2c8;
  padding: 0.8rem 0;
  margin-block: 0.7rem;
  display: grid;
  gap: 0.5rem;
}
span {
  overflow-wrap: anywhere;
}
strong {
  font-size: 1.1rem;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
@media print {
  .dispute-account {
    display: none;
  }
}
</style>
