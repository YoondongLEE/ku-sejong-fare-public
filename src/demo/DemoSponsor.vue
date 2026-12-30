<!-- 데모에서 후원 상태를 바꾸는 체험용 조작부다. -->
<script setup lang="ts">
defineProps<{ offer?: number }>();
defineEmits(["send"]);
</script>
<template>
  <div v-if="offer" class="demo-step">
    <b>데모 · 후원 과정 체험</b>
    <p>
      예시 신청을 예약하고 가상 계좌 확인, 송금 완료, 후배의 감사 인사까지
      체험해 보세요. 실제 돈은 오가지 않습니다.
    </p>
    <button @click="$emit('send', 'reserve', { id: offer })">
      예시 신청 #{{ offer }} 예약하기
    </button>
  </div>
</template>
<style scoped>
.demo-step {
  display: grid;
  gap: 10px;
  padding: 16px;
  border: 1px dashed var(--control-line);
  background: var(--paper);
}
.demo-step b {
  color: var(--ku);
}
.demo-step p {
  font-size: 15px;
  margin: 0;
}
</style>
