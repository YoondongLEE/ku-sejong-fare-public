<script setup lang="ts">
import { ref } from "vue";
import { X, ZoomIn } from "lucide-vue-next";
defineProps<{ alumni: boolean }>();
const example = ref<HTMLDialogElement>();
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
        학사행정과 학적정보 제목부터 <b>과정</b>까지 한 장에 담습니다.
        주민등록번호 뒷자리가 가려져 있으면 화면을 자르지 않아도 됩니다.
        번호가 모두 보이면 뒷자리를 가린 뒤 제출합니다.
      </li>
      <li>
        얼굴 사진은 가리셔도 무방합니다. 영문 이름과 성별도 가릴 수 있습니다.
      </li>
    </ol>
    <div class="example">
      <button
        type="button"
        class="preview"
        aria-label="학적정보 예시 크게 보기"
        aria-haspopup="dialog"
        @click="example?.showModal()"
      >
        <img src="/kupid-example-masked.png" width="1044" height="1434" alt="" />
        <span><ZoomIn :size="16" /> 크게 보기</span>
      </button>
      <div>
        <h3>학적정보 캡처 예시</h3>
        <p>예시에서는 개인정보를 가렸습니다.</p>
        <p>
          제출할 때는 <b>한글 이름, 학번, 학적 상태, 학과/전공, 학사과정</b>이
          모두 보여야 합니다. 학과 입력란에는 괄호 안 전공명만 적어도 됩니다.
        </p>
      </div>
    </div>
    <dialog
      ref="example"
      aria-label="KUPID 학적정보 캡처 예시"
      @click.self="example?.close()"
    >
      <button type="button" aria-label="닫기" @click="example?.close()">
        <X :size="24" />
      </button>
      <img
        src="/kupid-example-masked.png"
        width="1044"
        height="1434"
        alt="KUPID 학사행정의 학적정보 제목부터 기본정보와 학과/전공, 과정까지 담은 화면입니다. 예시에서만 이름과 학번, 학과와 과정을 가렸습니다."
      />
    </dialog>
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
.example {
  display: grid;
  grid-template-columns: minmax(90px, 26%) 1fr;
  gap: clamp(12px, 4vw, 24px);
  align-items: center;
  border-block: 1px solid var(--line);
  padding-block: 16px;
}
.example h3 {
  margin: 0;
}
.example p {
  margin-top: 6px;
  font-size: 15px;
  line-height: 1.55;
}
.preview {
  flex-direction: column;
  gap: 0;
  padding: 0;
  overflow: hidden;
  cursor: zoom-in;
}
.preview span {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 0;
  font-size: 13px;
  color: var(--ku);
  border-top: 1px solid var(--line);
  width: 100%;
  justify-content: center;
}
dialog img {
  width: min(96vw, calc((98dvh - 50px) * 1044 / 1434));
}
dialog button:enabled:hover {
  background-color: var(--ku);
}
</style>
