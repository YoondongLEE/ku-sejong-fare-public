<script setup lang="ts">
import { travelWindow } from "./travel";
import { computed, ref } from "vue";
import { ChevronDown } from "lucide-vue-next";
import CertificateGuide from "./CertificateGuide.vue";
import ReceiptGuide from "./ReceiptGuide.vue";
import RefundTerms from "./RefundTerms.vue";
import { demo } from "./api";
import { displayTime } from "./deadlines";

const props = defineProps<{ m: any }>();
defineEmits(["go"]);
const student = ref(props.m.role !== "alumni");
const action = computed(() => {
  const m = props.m;
  if (m.ended) return student.value ? "내 요청 보기" : "내 후원 보기";
  if (student.value ? m.intake : m.booking)
    return student.value ? "교통비 신청하기" : "후원하기";
  if (
    m.registration &&
    (!m.role || (student.value && m.verification !== "APPROVED"))
  )
    return student.value ? "학적 인증하기" : "졸업생 가입하기";
  if (m.role) return student.value ? "내 요청 보기" : "내 후원 보기";
  return "";
});
</script>

<template>
  <section class="guide">
    <div class="pair" role="group" aria-label="이용자 구분">
      <button
        :class="{ primary: student }"
        :aria-pressed="student"
        @click="student = true"
      >
        재학생
      </button>
      <button
        :class="{ primary: !student }"
        :aria-pressed="!student"
        @click="student = false"
      >
        졸업생
      </button>
    </div>
    <dl class="guide-dates">
      <div v-if="!demo && !m.ended && m.venue">
        <dt>학생총회</dt>
        <dd>{{ m.venue.split(" · ")[0].replace(/^2026년 /, "") }}</dd>
      </div>
      <div>
        <dt>지원 대상</dt>
        <dd>
          <b class="keep">{{ travelWindow }}</b> 이용분
        </dd>
      </div>
      <div v-if="m.starts && !demo && !m.ended">
        <dt>{{ student ? "교통비 신청" : "후원 예약" }}</dt>
        <dd>{{ displayTime(m.starts) }}부터</dd>
      </div>
      <div v-if="student && m.cap">
        <dt>지원 한도</dt>
        <dd>
          1인당 왕복 <b>{{ m.cap.toLocaleString("ko-KR") }}원</b>
        </dd>
      </div>
      <div v-if="student && m.closes">
        <dt>신청 마감</dt>
        <dd>{{ displayTime(m.closes) }}</dd>
      </div>
      <div>
        <dt>{{ student && !m.closes ? "신청·후원 마감" : "후원 마감" }}</dt>
        <dd>{{ m.deadline ? displayTime(m.deadline) : "추후 공지" }}</dd>
      </div>
    </dl>
    <p class="travel-example">
      <b
        >12월 26일에 세종에 와서 27일 총회에 참석해도 왕복 신청이 가능합니다.</b
      >
      오는 길과 귀가편 모두 26~28일에 실제로 이용한 경우에 해당합니다.
    </p>
    <div class="step">
      <h2>
        <span>01</span
        >{{ student ? "가입 및 학적 인증" : "가입 및 이메일 확인" }}
      </h2>
      <p v-if="student">
        고려대학교 재학생은 <b>@korea.ac.kr</b> 이메일로 가입합니다. 메일에서
        인증 링크를 누릅니다.
      </p>
      <p v-else>
        ‘졸업생’을 선택하고 개인 이메일로 가입합니다. 메일의 인증 링크를 누르면
        별도 증빙 없이 후원할 수 있습니다.
      </p>
      <CertificateGuide v-if="student" />
    </div>
    <template v-if="student">
      <div class="step">
        <h2><span>02</span>현장 사진 준비</h2>
        <p>
          세종캠퍼스 테니스장에서 <b>행사 표지가 보이도록</b> 사진을 찍습니다.
          갤러리에서 사진의 상세 정보를 열고 사진과 촬영 날짜, 시각, 장소가 함께
          보이도록 캡처합니다.
        </p>
        <p>
          다른 사람의 얼굴과 불필요한 위치 정보는 가립니다. 접수 기간에는 귀가
          후에도 제출할 수 있습니다.
        </p>
      </div>
      <div class="step">
        <h2><span>03</span>교통비 신청</h2>
        <p>
          편도만 신청해도 됩니다. 왕복은 오는 길과 귀가를 이용한 뒤
          <b>각각 한 번씩</b> 신청하세요. 귀가편부터 신청해도 됩니다.
        </p>
        <p>
          현장 사진과 교통편별 영수증을 함께 제출하면 바로 게시됩니다. 학과·학번
          두 자리와 글은 홈에 공개됩니다. 매칭 대기 중에는 졸업생이 증빙을 볼 수
          있으니 개인정보와 QR·바코드는 가려 주세요.
        </p>
        <ReceiptGuide />
        <p>
          본인 명의의 계좌를 입력하고 매칭될 후원자에게 계좌를 제공하는 데
          동의합니다. 후원 마감까지 동문과 연결되지 않으면 지원을 받을 수
          없습니다.
        </p>
      </div>
      <div class="step">
        <h2><span>04</span>입금 확인과 감사 인사</h2>
        <p>
          신청 후에는 따로 승인할 필요가 없습니다. 후원자가 송금 완료를 표시하면
          지원 완료 목록에 올라갑니다. 은행 앱에서 실제 입금액을 확인해 주세요.
        </p>
        <p>
          <b>내 요청</b>에서 감사 인사를 남길 수 있습니다. 감사 인사는 선택
          사항이며 홈에 공개됩니다. 입금되지 않았거나 금액이 다르면
          <b>미입금·오류 신고</b>를 눌러 주세요.
        </p>
      </div>
    </template>
    <template v-else>
      <div class="step">
        <h2><span>02</span>후원 예약</h2>
        <p>
          <b>후원하기</b>에서 신청 금액, 구간과 증빙을 확인하세요. 신청별
          <b>후원하기</b> 버튼을 누르면 즉시 한 건이 예약됩니다. 현장 사진과
          영수증은 매칭 대기 중에만 볼 수 있습니다.
        </p>
        <p>
          기차·고속버스·비행기도 실제 탑승일이 <b>{{ travelWindow }}</b>이어야
          합니다. 미리 결제한 표는 영수증이나 이용 내역에서 탑승일을 확인해
          주세요.
        </p>
        <p>
          예약 후 <b>내 후원</b>에서 한마디를 저장하면 후배에게 전달됩니다.
          기본은 익명이며, 원하면 학과와 입학 연도 끝 두 자리, 이름(선택)을 함께
          남길 수 있습니다. 한마디와 공개에 동의한 정보는 송금 완료 표시 후 홈에
          표시됩니다.
        </p>
        <p>
          예약하면 <b>내 후원</b>에서 바로 계좌를 확인할 수 있습니다.
          <b>예약 후 15분 안에</b> 계좌를 열지 않으면 예약이 취소됩니다.
        </p>
      </div>
      <div class="step">
        <h2><span>03</span>송금 및 완료 표시</h2>
        <p>
          계좌를 열면 예약을 취소할 수 없습니다. 은행 앱에서 기존 이체 내역을
          확인하고 학생 계좌로 신청 금액을 한 번만 송금합니다.
        </p>
        <p>
          이체가 완료되면 <b>송금 완료 표시</b>를 누르고 계좌 정보를 삭제합니다.
          즉시 지원 완료로 처리됩니다. 이체 결과가 불확실하면 다시 송금하지 말고
          <b>미입금·오류 신고</b>를 이용합니다.
        </p>
      </div>
    </template>
    <p>
      신청 내용이 의심되면 해당 글의 <b>신고하기</b>를 눌러 주세요. 확인이 끝날
      때까지 새 예약을 받지 않습니다. 송금 문제는 내역에서 ‘미입금·오류 신고’를
      이용하세요.
    </p>
    <details :key="String(student)" class="conditions">
      <summary>취소·환불 및 반환 조건 <ChevronDown :size="18" /></summary>
      <RefundTerms :terms="m.refundTerms" />
      <p>
        수령 후 취소·환불되거나 중복으로 지급된 경우 카카오톡으로 신청 번호와
        사유를 알립니다.
      </p>
    </details>
    <button
      v-if="action && (!m.role || m.role === (student ? 'student' : 'alumni'))"
      class="primary"
      @click="$emit('go', student ? 'student' : 'alumni')"
    >
      {{ action }}
    </button>
    <div class="guide-help">
      <p>
        심사 결과에 이의가 있으면
        {{ m.deadline ? displayTime(m.deadline, 5) : "후원 마감 5일 후" }}까지
        카카오톡으로 재검토를 요청할 수 있습니다.
      </p>
      <p>문의할 때는 계좌번호, 비밀번호, 증빙 사진을 보내지 않습니다.</p>
    </div>
  </section>
</template>

<style scoped>
.guide {
  gap: 0;
}
.guide-dates {
  display: grid;
  gap: 7px;
  margin-top: 20px;
  padding: 15px 18px;
  background: var(--paper);
  font-size: 15px;
}
.guide-dates div {
  display: grid;
  grid-template-columns: 6em minmax(0, 1fr);
  gap: 8px;
}
dt {
  color: var(--ink);
}
dd {
  font-weight: 600;
}
dd b,
h2 span {
  color: var(--ku);
}
.travel-example {
  margin-top: 14px;
}
.step {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 24px 0;
  border-bottom: 1px solid var(--line);
}
.step > p b {
  white-space: nowrap;
}
h2 {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 3px;
}
h2 span {
  font:
    650 0.84em/1 "Pretendard Variable",
    sans-serif;
  letter-spacing: 0;
}
.conditions {
  border-bottom: 1px solid var(--line);
  margin-bottom: 22px;
}
.conditions p {
  margin-top: 10px;
}
.guide-help {
  margin-top: 18px;
}
.guide-help p + p {
  margin-top: 6px;
}
.guide-help p {
  font-size: 14px;
  color: var(--ink);
}
@media (max-width: 480px) {
  .guide-dates {
    padding: 12px 10px;
    font-size: 14px;
    margin-top: 14px;
  }
  .step {
    padding: 20px 0;
    gap: 9px;
  }
}
</style>
