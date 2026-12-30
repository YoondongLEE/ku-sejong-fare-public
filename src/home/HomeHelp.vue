<!-- 홈에서 신청·후원 기간과 상세 이용 안내로 가는 경로를 제공한다. -->
<script setup lang="ts">
import type { SiteState } from "../models";
import { ArrowRight, ChevronDown } from "lucide-vue-next";
import { applicationsClosed, displayTime } from "./deadlines";

defineProps<{ m: SiteState }>();
</script>

<template>
  <div class="help-lines">
    <details>
      <summary>신청 및 후원 기간 <ChevronDown :size="18" /></summary>
      <p v-if="m.registration && !m.intake && !applicationsClosed(m)">
        지금은 회원가입과 재학생 학적 인증이 가능합니다.
        <template v-if="m.starts"
          >지원 신청, 후원 예약은 {{ displayTime(m.starts) }}부터
          가능합니다.</template
        >
      </p>
      <p v-if="m.closes">신청 마감 · {{ displayTime(m.closes) }}</p>
      <p v-if="m.ended && m.closes">
        신청 마감 후에는 기존 신청 건에 한해 후원을 받았습니다.
      </p>
      <p v-else-if="m.closes && m.booking">
        마감 전에 접수된 신청은 마감 후에도 후원할 수 있습니다.
      </p>
      <p v-if="m.ended">후원이 마감되었습니다.</p>
      <p v-else-if="!m.deadline">후원 마감일은 추후 공지합니다.</p>
      <p v-else>후원 마감 · {{ displayTime(m.deadline) }}</p>
      <p v-if="!m.closes">후원이 마감되면 신규 신청도 종료됩니다.</p>
    </details>
    <RouterLink to="/guide"
      >신청 및 후원 방법 <ArrowRight :size="18"
    /></RouterLink>
  </div>
</template>

<style scoped>
.invitation .help-lines {
  --inset: clamp(12px, 4vw, 27px);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin-bottom: clamp(16px, 2vw, 22px);
}
/* Keep the date text full width below both controls. */
.invitation details {
  grid-area: 1 / 1 / 2 / -1;
  padding-bottom: 0;
  border-bottom: 0;
}
.invitation summary {
  width: 50%;
  padding-right: var(--inset);
}
.invitation a {
  grid-area: 1 / 2;
  position: relative;
  padding-left: var(--inset);
}
.invitation a::before {
  content: "";
  position: absolute;
  left: 0;
  height: 16px;
  border-left: 1px solid var(--line);
}
.invitation summary,
.invitation a {
  min-height: clamp(44px, 5vw, 48px);
  font-size: clamp(14px, 1.6vw, 15px);
}
.invitation p {
  font-size: 14px;
  line-height: 1.7;
}
.invitation p:last-child {
  padding-bottom: 14px;
}
</style>
