<!-- 신청 내역의 문제를 정해진 사유로 신고한다. -->
<script setup lang="ts">
import { ref, computed } from "vue";
import { reportReasons } from "../shared/reportReasons";
const props = defineProps<{
  id: number;
  eligible: boolean;
  expense: boolean;
}>();
const reasons = computed(() =>
  Object.fromEntries(
    Object.entries(reportReasons).filter(
      ([key]) => !props.expense || key !== "travel_date",
    ),
  ),
);
const emit = defineEmits(["report"]);
const expanded = ref(false),
  category = ref(""),
  detail = ref("");

// 사유를 확인한 뒤 선택한 신청에 신고를 접수한다.
function submit() {
  const reason = detail.value.trim();
  if (!category.value || (category.value === "other" && !reason)) return;
  if (!confirm("#" + props.id + " 신청을 신고하시겠습니까?")) return;
  emit("report", { id: props.id, category: category.value, detail: reason });
  expanded.value = false;
  category.value = detail.value = "";
}
</script>
<template>
  <div class="flag">
    <button
      class="toggle"
      type="button"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? "신고 닫기" : "신고하기" }}
    </button>
    <template v-if="expanded">
      <p v-if="!eligible">
        학적 인증을 마친 재학생과 졸업생이 신고할 수 있습니다.
        <RouterLink to="/verify">회원 확인</RouterLink>
      </p>
      <form v-else @submit.prevent="submit">
        <b>신고 사유</b>
        <label v-for="(title, key) in reasons" :key="key"
          ><input
            type="radio"
            required
            :value="key"
            name="category"
            v-model="category"
          />{{ title }}</label
        >
        <label
          >상세 내용 {{ category === "other" ? "(필수)" : "(선택)"
          }}<input
            maxlength="70"
            v-model="detail"
            placeholder="개인정보 제외, 70자 이내"
            :required="category === 'other'"
        /></label>
        <small>접수 즉시 새 예약을 막고 운영자가 확인합니다.</small>
        <button
          class="primary"
          :disabled="!category || (category === 'other' && !detail.trim())"
        >
          신고 접수
        </button>
      </form>
    </template>
  </div>
</template>
<style scoped>
.flag {
  grid-column: 1/-1;
  min-width: 0;
  display: grid;
}
.toggle {
  justify-self: end;
  border: none;
  background: transparent;
  padding: 0;
  color: var(--ku);
  font-size: 14px;
  min-height: 44px;
}
form {
  display: grid;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid var(--line);
}
label:has([type="radio"]) {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 42px;
  font-weight: 500;
}
input[type="radio"] {
  width: 19px;
  min-width: 19px;
  min-height: 19px;
  height: 19px;
  margin: 0;
  accent-color: var(--ku);
}
</style>
