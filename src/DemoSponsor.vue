<script setup lang="ts">
const props = defineProps<{
  offer?: number;
  row?: { id: number; rid: string; status: "RESERVED" | "SENT" };
}>();
const emit = defineEmits<{
  send: [op: string, body: { id: number; rid?: string }];
}>();
function advance() {
  const { row, offer } = props;
  if (row) {
    emit(
      "send",
      row.status === "RESERVED" ? "demoStudentConsent" : "demoStudentReceive",
      { id: row.id, rid: row.rid },
    );
  } else if (offer) emit("send", "reserve", { id: offer });
}
</script>
<template>
  <div v-if="offer || row" class="demo-step">
    <template v-if="!row">
      <b>데모 · 후원 과정 체험</b>
      <p>
        예시 신청을 예약하고 학생 동의부터 수령 확인까지 한 화면에서 진행해
        보세요. 실제 돈은 오가지 않습니다.
      </p>
      <button @click="advance">예시 신청 #{{ offer }} 예약하기</button>
    </template>
    <template v-else-if="row.status === 'RESERVED'">
      <b>데모 · 학생의 계좌 제공 동의</b>
      <p>학생이 계좌 제공에 동의한 뒤의 화면을 확인할 수 있습니다.</p>
      <button class="primary" @click="advance">학생 동의 체험하기</button>
    </template>
    <template v-else>
      <b>데모 · 학생의 입금 확인</b>
      <p>학생이 수령을 확인하면 홈의 지원 완료 목록에 표시됩니다.</p>
      <button class="primary" @click="advance">학생 수령 확인 체험하기</button>
    </template>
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
