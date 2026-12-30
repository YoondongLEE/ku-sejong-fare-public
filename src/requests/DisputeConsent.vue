<!-- 신고 처리용 계좌 보관에 관한 안내와 동의 입력을 함께 표시한다. -->
<script setup lang="ts">
const consent = defineModel<boolean>({ required: true });
</script>
<template>
  <div class="dispute-consent">
    <label class="agree">
      <input type="checkbox" v-model="consent" required />
      <span
        >[필수] 미입금·송금 오류 확인을 위한 계좌 보관과 운영자 열람에
        동의합니다.</span
      >
    </label>
    <small>
      동의하지 않으면 지원을 신청하거나 수령 계좌를 수정할 수 없습니다. 은행명,
      전체 계좌번호, 예금주를 암호화해 후원 마감 7일 뒤까지 보관합니다. 마감일이
      미정이면 동의일로부터 최대 7일간 보관합니다. 미입금·송금 오류 신고 처리
      중에만 운영자가 열람할 수 있고 열람 이력을 남깁니다. 신고가 끝나거나
      신청을 취소하면 즉시 삭제합니다.
    </small>
  </div>
</template>
<style scoped>
.dispute-consent {
  margin-block: 1rem;
}
small {
  display: block;
  margin-top: 0.5rem;
  line-height: 1.65;
}
</style>
