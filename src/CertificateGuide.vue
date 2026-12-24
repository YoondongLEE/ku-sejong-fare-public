<script setup lang="ts">
defineProps<{ alumni: boolean }>();
</script>
<template>
  <p v-if="alumni">
    고려대학교 졸업증명서 한 장을 제출합니다. 졸업장이나 포털 화면으로는 인증할
    수 없습니다. 학번은 입력하지 않습니다.
  </p>
  <template v-else>
    <dl class="documents" aria-label="학적별 제출 서류">
      <div>
        <dt>재학생·초과학기생</dt>
        <dd>재학증명서</dd>
      </div>
      <div>
        <dt>휴학생</dt>
        <dd>휴학증명서</dd>
      </div>
      <div>
        <dt>수료생</dt>
        <dd>수료증명서</dd>
      </div>
      <div>
        <dt>졸업유예생</dt>
        <dd>학사학위취득 유예확인서 또는 졸업유예증명서</dd>
      </div>
    </dl>
    <p>
      현재 학적에 맞는 서류 한 장을 제출합니다. 포털이나 메일 프로필 화면은
      인정하지 않습니다. 증명서에 학번이 없어도 신청할 수 있습니다.
    </p>
  </template>
  <p>
    발급일 제한은 없습니다. 학교명, 증명서 제목, 성명, 소속이 선명하게 보이도록
    문서 전체를 촬영하거나 캡처합니다.
    생년월일·주민등록번호·주소·얼굴·문서확인번호·바코드는 가려야 합니다.
  </p>
</template>
<style scoped>
.documents {
  margin: 0;
  border-top: 1px solid #d9cdbf;
}
.documents div {
  display: grid;
  grid-template-columns: minmax(0, 42%) 1fr;
  gap: 0.7rem;
  padding: 0.65rem 0;
  border-bottom: 1px solid #e7ded4;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
dt {
  font-weight: 700;
}
dd {
  margin: 0;
}
</style>
