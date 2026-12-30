<!-- 인증 메일을 찾는 순서와 스팸함 확인 방법을 안내한다. -->
<script setup lang="ts">
import { MailWarning } from "lucide-vue-next";
</script>

<template>
  <div class="spam-notice">
    <div>
      <MailWarning :size="20" aria-hidden="true" />인증 메일이 안 보이나요?
    </div>
    <h2>스팸메일함도 꼭 확인해 주세요</h2>
  </div>
  <p>
    메일의 인증 링크를 누른 뒤 이 화면으로 돌아와 주세요. 다른 기기에서
    인증했다면 다시 로그인해 주세요.
  </p>
</template>

<style scoped>
.spam-notice {
  background: #fff0ef;
  border: 1px solid #e4b6bc;
  border-radius: 4px;
  padding: 16px 10px;
  color: var(--ku);
  text-align: center;
}
.spam-notice div {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 600;
}
.spam-notice h2 {
  margin-top: 6px;
  font-family: inherit;
  font-size: clamp(22px, 5.6vw, 28px);
  line-height: 1.3;
}
</style>
