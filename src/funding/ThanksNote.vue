<!-- 지원을 받은 신청자가 남긴 감사 인사를 작성하거나 삭제한다. -->
<script setup lang="ts">
import { ref, watch } from "vue";
const props = defineProps<{
  row: { id: number; rid: string; thanks?: string | null };
  simulate?: boolean;
}>();
const emit = defineEmits(["send"]);
const draft = ref("");
const editing = ref(false);
watch(
  () => props.row.thanks,
  () => {
    editing.value = false;
    draft.value = "";
  },
);

// 작성한 감사 인사를 해당 신청에 연결한다.
function write(message: string) {
  emit("send", props.simulate ? "demoThank" : "thank", {
    id: props.row.id,
    rid: props.row.rid,
    message,
  });
}

// 등록한 감사 인사만 삭제한다.
function remove() {
  if (confirm("공개된 감사 인사를 삭제하시겠습니까?")) write("");
}
</script>
<template>
  <div class="thanks" :class="{ sample: simulate }">
    <b v-if="simulate">데모 · 후배의 감사 인사</b>
    <form v-if="editing" @submit.prevent="write(draft.trim())">
      <label
        >후원 감사 메시지 (선택)
        <input
          v-model="draft"
          maxlength="120"
          placeholder="선배님 덕분에 잘 다녀왔습니다!"
          required
        />
      </label>
      <small
        >게시하면 후원자에게 전달되고 홈의 지원 완료 목록에 공개됩니다. 이름과
        연락처는 적지 마세요.</small
      >
      <div class="pair">
        <button type="button" @click="editing = false">취소</button>
        <button
          class="primary"
          :disabled="!draft.trim() || draft.trim() === row.thanks"
        >
          감사 인사 게시
        </button>
      </div>
    </form>
    <template v-else>
      <button
        @click="
          draft = row.thanks || '';
          editing = true;
        "
      >
        {{ row.thanks ? "감사 인사 수정" : "감사 인사 남기기 (선택)" }}
      </button>
      <button v-if="row.thanks" @click="remove">감사 인사 삭제</button>
    </template>
  </div>
</template>
<style scoped>
.thanks,
form {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.sample {
  border: 1px dashed var(--control-line);
  padding: 16px;
}
.sample b {
  color: var(--ku);
}
</style>
