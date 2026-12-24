<script setup lang="ts">
defineProps<{ alumni: boolean }>();
</script>
<template>
  <template v-if="alumni">
    <p>
      고려대학교 졸업증명서 한 장을 제출합니다. 발급일 제한은 없습니다.
      졸업장이나 포털 화면으로는 인증할 수 없습니다. 학번은 입력하지 않습니다.
    </p>
    <p>
      학교명, 졸업증명서 제목, 성명, 소속이 선명하게 보이도록 문서 전체를
      촬영하거나 캡처합니다.
      생년월일·주민등록번호·주소·얼굴·문서확인번호·바코드는 가려야 합니다.
    </p>
  </template>
  <template v-else>
    <p>
      고려대학교 학부생만 신청할 수 있습니다. 재학·휴학·수료·초과학기·졸업유예
      상태를 인정합니다.
    </p>
    <ol>
      <li><b>KUPID → 학사행정 → 학적 → 학적정보</b>에서 기본정보를 엽니다.</li>
      <li>
        학사행정과 학적정보 제목부터 <b>과정</b>까지 한 장에 담습니다. 한글
        이름, 학번, 학적 상태, 학과/전공, 학사과정 표시가 보여야 합니다.
      </li>
      <li>
        <b>얼굴 사진을 가리고 주민등록번호 항목 위에서 자릅니다.</b> 영문 이름과
        성별도 가릴 수 있습니다.
      </li>
    </ol>
    <p>
      학적정보 화면만 인정합니다. 재학증명서나 일반 ‘사용자 정보’ 화면으로는
      신청할 수 없습니다.
    </p>
  </template>
</template>
<style scoped>
ol {
  padding-left: 1.3rem;
  list-style: decimal;
  line-height: 1.65;
  word-break: keep-all;
}
li + li {
  margin-top: 0.55rem;
}
li::marker {
  color: var(--ku);
  font-weight: 700;
}
</style>
