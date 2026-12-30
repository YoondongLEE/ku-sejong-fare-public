<!-- 택시비 나눠 신청한 건의 참여 상태와 신청자별 안내를 표시한다. -->
<script setup lang="ts">
import { CarFront } from "lucide-vue-next";

defineProps<{
  split: {
    seat: number;
    seats: number;
    joined: number;
    completed: number;
    waiting: number;
    total: number;
  };
  owner?: boolean;
}>();
</script>
<template>
  <div class="taxi-status">
    <div class="between">
      <b
        ><CarFront :size="19" aria-hidden="true" /> 기존 동승 신청
        {{ split.seat }}/{{ split.seats }}</b
      ><span>전체 {{ split.total.toLocaleString("ko-KR") }}원</span>
    </div>
    <progress
      aria-label="동승자 지원 완료"
      :max="split.seats"
      :value="split.completed"
    />
    <p>
      신청 {{ split.joined }}명 · 매칭 대기 {{ split.waiting }}명 · 지원 완료
      {{ split.completed }}명
    </p>
    <small v-if="!owner"
      >공동 영수증입니다. 이 학우의 신청 금액만 송금하세요.</small
    >
  </div>
</template>
<style scoped>
.taxi-status {
  background: var(--paper);
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 6px;
  font-size: 14px;
}
.taxi-status b {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--ku);
}
progress {
  accent-color: var(--ku);
  width: 100%;
  height: 8px;
  display: block;
  margin: 10px 0 6px;
}
p {
  margin: 0;
  font-size: 14px;
}
.between {
  flex-wrap: wrap;
}
</style>
