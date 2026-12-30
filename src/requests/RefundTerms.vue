<!-- 신청 전에 확인할 반환 조건을 서버가 제공한 문안으로 표시한다. -->
<script setup lang="ts">
import { computed, watch } from "vue";
const props = defineProps<{
  terms?: { version: string; wording: string; expense_wording?: string };
  expense?: string;
  party?: "student";
}>();
const wording = computed(() =>
  props.expense ? props.terms?.expense_wording : props.terms?.wording,
);
const accepted = defineModel<string>({ default: "" });
watch(
  () => [props.terms?.version, wording.value, props.expense],
  (next, old) => {
    if (next.some((value, i) => value !== old[i])) accepted.value = "";
  },
);
</script>

<template>
  <div v-if="terms?.version && wording" class="refund-terms">
    <h3>{{ expense || "교통비" }} 부정수급 방지 및 반환 조건</h3>
    <p v-for="paragraph in wording.split('\n\n')" :key="paragraph">
      {{ paragraph }}
    </p>
    <label v-if="party" class="agree">
      <input
        type="checkbox"
        required
        v-model="accepted"
        :true-value="terms.version"
        false-value=""
      />
      <span
        >[필수]
        {{ expense ? "직접 부담한 " + expense : "실제 이용한 교통비" }}만
        신청하며 위 반환 조건에 동의합니다.</span
      >
    </label>
  </div>
  <p class="note" v-else-if="party">
    반환 조건을 불러오지 못했습니다. 새로고침 후 다시 시도하시기 바랍니다.
  </p>
</template>

<style scoped>
.refund-terms {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.refund-terms p {
  margin-top: 10px;
  font-size: 15px;
  line-height: 1.65;
}
.agree {
  margin-top: 14px;
  color: var(--ku);
  justify-content: flex-start;
}
</style>
