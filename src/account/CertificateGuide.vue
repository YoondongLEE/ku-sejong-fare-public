<!-- 신청자가 학적 증빙에 남겨야 할 항목을 예시 화면으로 안내한다. -->
<script setup lang="ts">
import { ref } from "vue";
import { X, ZoomIn } from "lucide-vue-next";
const guideImage = "/kupid-example-masked.png";
const hasGuide = import.meta.env.HAS_GUIDE;
const example = ref<HTMLDialogElement>();
</script>
<template>
  <p>
    고려대학교 학부생만 신청할 수 있습니다.<br />
    휴학생, 수료생, 초과학기생, 졸업유예생도
    <span class="keep">‘재학생’을 선택합니다.</span>
  </p>
  <p>
    <b class="path">KUPID → 학사행정 → 학적 → 학적정보</b>
    학적정보 제목과 기본정보를 한 장에 담아 주세요. 학년·학기 옆에
    <b>‘재학’이 보이면 ‘과정’ 칸이 잘려도 됩니다.</b>
    다른 학적 상태라면 ‘학사과정’까지 보여 주세요. 재학증명서와 ‘사용자 정보’
    화면은 인정되지 않습니다.
  </p>
  <p v-if="!hasGuide">
    한글 이름, 학번, 학년·학기 옆 학적 상태, 학과·전공이 모두 보여야 합니다.
  </p>
  <div v-else class="example">
    <button
      type="button"
      class="preview"
      aria-label="학적정보 예시 크게 보기"
      aria-haspopup="dialog"
      @click="example?.showModal()"
    >
      <img :src="guideImage" width="1044" height="1434" alt="" />
      <span><ZoomIn :size="16" /> 크게 보기</span>
    </button>
    <div>
      <h3>학적정보 캡처 예시</h3>
      <p>개인정보를 가린 예시입니다.</p>
      <p>
        실제 제출할 때는
        <b>한글 이름, 학번, 학년·학기 옆 학적 상태, 학과·전공</b>이 모두 보여야
        합니다.
      </p>
    </div>
  </div>
  <dialog
    v-if="hasGuide"
    ref="example"
    aria-label="KUPID 학적정보 캡처 예시"
    @click.self="example?.close()"
  >
    <button type="button" aria-label="닫기" @click="example?.close()">
      <X :size="24" />
    </button>
    <img
      :src="guideImage"
      width="1044"
      height="1434"
      alt="KUPID 학사행정의 학적정보 제목부터 기본정보와 학과/전공, 과정까지 담은 화면입니다. 예시에서만 이름과 학번, 학과와 과정을 가렸습니다."
    />
  </dialog>
  <p>
    학적 인증에는 주민등록번호와 계좌번호가 필요하지 않습니다. 개인정보 보호를
    위해 두 항목은 가리는 것을 권장합니다.
  </p>
  <p>얼굴 사진은 가리셔도 무방합니다. 영문 이름과 성별도 가릴 수 있습니다.</p>
</template>
<style scoped>
.path {
  display: block;
  margin-bottom: 4px;
  font-size: clamp(14px, 3.8vw, 16px);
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
