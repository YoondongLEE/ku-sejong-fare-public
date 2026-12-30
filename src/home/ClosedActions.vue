<!-- 마감 범위에 따라 신청과 후원 버튼을 안내 창 또는 기존 경로에 연결한다. -->
<script setup lang="ts">
import { nextTick, ref } from "vue";
import { ArrowRight, HeartHandshake } from "lucide-vue-next";

defineProps<{ ended: boolean }>();
defineEmits(["sponsor"]);
const dialog = ref<HTMLDialogElement>();
const audience = ref<"student" | "alumni">("student");

// 버튼을 누른 대상에 맞게 문구를 바꾼 뒤 안내 창을 연다.
async function thank(who: "student" | "alumni") {
  audience.value = who;
  await nextTick();
  dialog.value?.showModal();
}
</script>

<template>
  <div class="actions">
    <button
      type="button"
      class="primary"
      aria-haspopup="dialog"
      @click="thank('student')"
    >
      <span>재학생</span>
      <b>지원 신청하기 <ArrowRight /></b>
    </button>
    <button
      type="button"
      :aria-haspopup="ended ? 'dialog' : undefined"
      @click="ended ? thank('alumni') : $emit('sponsor')"
    >
      <span>졸업생</span>
      <b>동문 후원하기 <ArrowRight /></b>
    </button>
  </div>
  <dialog
    ref="dialog"
    aria-labelledby="thanks-heading"
    aria-describedby="thanks-message"
  >
    <HeartHandshake :size="32" :stroke-width="1.5" aria-hidden="true" />
    <h2 id="thanks-heading">
      {{
        ended ? "신청과 후원이 종료되었습니다." : "신규 신청이 마감되었습니다."
      }}
    </h2>
    <p id="thanks-message">
      <template v-if="audience === 'alumni'">
        후배들의 발걸음에 힘을 보태 주신<br />선배님들께 진심으로 감사드립니다.
      </template>
      <template v-else>
        총회에 함께해 주신 학우 여러분께<br />진심으로 감사드립니다.
      </template>
    </p>
    <form method="dialog">
      <button class="primary" autofocus>확인</button>
    </form>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(390px, 100% - 32px);
  padding: 30px clamp(16px, 5vw, 28px) 22px;
  border-top: 3px solid var(--ku);
  border-radius: 6px;
  background: var(--paper);
  text-align: center;
}
dialog::backdrop {
  background: rgb(28 14 15 / 54%);
}
dialog svg {
  color: var(--ku);
  margin: 0 auto 14px;
}
h2 {
  color: var(--ku);
  font-size: clamp(18px, 5.4vw, 22px);
  margin: 0;
}
p {
  white-space: pre-line;
  margin: 12px 0 22px;
  font-size: 15px;
}
button.primary {
  width: 100%;
}
</style>
