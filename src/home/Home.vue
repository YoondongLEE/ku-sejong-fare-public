<!-- 접수 상태에 맞는 주요 동작과 공개 통계를 같은 일정 기준으로 보여 준다. -->
<script setup lang="ts">
import type { SiteState } from "../models";
import { travelWindow } from "../requests/travel";
import { computed } from "vue";
import ClosedActions from "./ClosedActions.vue";
import HomeHelp from "./HomeHelp.vue";
import { ArrowRight } from "lucide-vue-next";
import AssemblyGallery from "../community/AssemblyGallery.vue";
import ShareNotice from "../shared/ShareNotice.vue";
import HomeLists from "./HomeLists.vue";
import type { Entry } from "./HomeEntries.vue";
import { demo } from "../api";
import { applicationsClosed, displayTime } from "./deadlines";
const props = defineProps<{
  m: SiteState;
  lists?: { completed: Entry[]; waiting: Entry[] };
}>();
const emit = defineEmits(["go", "send"]);
// Approximate the tabular digits, grouping marks and smaller unit in em.
const totalWidth = computed(() => {
  const digits = String(props.m.total ?? 0).length;
  return digits * 0.59 + Math.floor((digits - 1) / 3) * 0.21 + 0.55;
});
const finalSummary = computed(() => props.m.ended === true);
const showParticipation = computed(
  () => props.m.intake || props.m.booking || finalSummary.value,
);
const participants = computed(() => {
  const counts = props.m.verifiedCounts;
  return counts
    ? [
        ["발걸음을 내디딘 후배", counts.students.toLocaleString("ko-KR")],
        ["마음을 보탠 선배", counts.alumni.toLocaleString("ko-KR")],
      ]
    : [];
});
const closed = computed(() => applicationsClosed(props.m));
// Keep the ordinary history links when sponsorship is unavailable.
const showClosedActions = computed(
  () =>
    (closed.value && props.m.booking && !props.m.ended) || finalSummary.value,
);
const status = computed(() =>
  props.m.ended
    ? "신청·후원 종료"
    : closed.value
      ? "신규 신청 마감"
      : props.m.intake
        ? "신청 접수 중"
        : props.m.registration
          ? "사전등록 중"
          : "접수 대기",
);
const event = computed(() => {
  const venue = demo
    ? "2026년 12월 27일(일) 13시 · 고려대학교 세종캠퍼스 테니스장"
    : props.m.venue;
  const [date, ...place] = (venue || "").split(" · ");
  return { date, place: place.join(" · ") };
});
</script>

<template>
  <ShareNotice
    v-if="!m.ended"
    :closes="m.closes"
    :closed="closed"
    :booking="!!m.booking"
  />
  <div class="cover">
    <slot name="gallery"><AssemblyGallery /></slot>
    <div class="invitation">
      <div class="status">
        <span>{{ status }}</span>동문 자율 운영
      </div>
      <h1>세종캠퍼스 학생총회<br /><em>참석 비용 지원</em></h1>
      <p class="intro">
        총회에 참석하는 후배들의 교통비·식비·숙박비를 동문이 지원합니다.
      </p>
      <dl class="schedule">
        <div v-if="event.date">
          <dt>{{ event.place ? "총회 일시" : "총회 안내" }}</dt>
          <dd>{{ event.date }}</dd>
        </div>
        <div v-if="event.place">
          <dt>장소</dt>
          <dd>{{ event.place }}</dd>
        </div>
        <div v-if="showClosedActions">
          <dt>지원 내용</dt>
          <dd>교통비·식비·숙박비</dd>
        </div>
        <template v-else>
          <div>
            <dt>교통비</dt>
            <dd>
              <span class="keep">{{ travelWindow }}</span> · 왕복 지원
            </dd>
          </div>
          <div>
            <dt>식비·숙박비</dt>
            <dd>이용일 제한 없이 본인 부담액 지원</dd>
          </div>
          <div v-if="m.closes && !m.ended">
            <dt>신청 마감</dt>
            <dd>{{ displayTime(m.closes) }}</dd>
          </div>
          <div v-else-if="m.starts && !m.ended">
            <dt>신청·후원</dt>
            <dd>{{ displayTime(m.starts) }}부터</dd>
          </div>
        </template>
        <div v-if="participants.length && !showParticipation">
          <dt>참여 현황</dt>
          <dd class="verified-counts">
            <span v-for="[label, count] in participants" :key="label"
              >{{ label }} <b>{{ count }}명</b></span
            >
          </dd>
        </div>
      </dl>
      <HomeHelp :m="m" />
      <ClosedActions
        v-if="showClosedActions"
        :ended="finalSummary"
        @sponsor="$emit('go', 'alumni')"
      />
      <div v-else class="actions">
        <button class="primary" @click="$emit('go', 'student')">
          <span>재학생</span>
          <b
            >{{
              m.intake
                ? "지원 신청하기"
                : m.ended ||
                    closed ||
                    (m.role === "student" && m.verification === "APPROVED")
                  ? "내 요청 보기"
                  : m.registration
                    ? "사전 인증하기"
                    : "신청 안내 보기"
            }}
            <ArrowRight
          /></b>
        </button>
        <button @click="$emit('go', 'alumni')">
          <span>졸업생</span>
          <b
            >{{
              m.booking
                ? "동문 후원하기"
                : m.registration && !m.role
                  ? "졸업생 가입하기"
                  : "후원 내역 보기"
            }}
            <ArrowRight
          /></b>
        </button>
      </div>
      <div
        v-if="participants.length && showParticipation"
        class="participation"
      >
        <h2>참여 현황</h2>
        <div class="verified-counts">
          <span v-for="[label, count] in participants" :key="label"
            >{{ label }} <b>{{ count }}<small>명</small></b></span
          >
        </div>
      </div>
      <small v-if="!demo && !showClosedActions"
        >학부생만 지원을 신청할 수 있습니다.<br />휴학생, 수료생, 초과학기생,
        졸업유예생도 <span class="keep">‘재학생’을 선택합니다.</span></small
      >
    </div>
  </div>
  <div class="ledger">
    <div class="ledger-title">
      <h2>참석 비용 지원 현황</h2>
      <small v-if="!demo && !showClosedActions"
        >후원자 송금 완료 표시 기준</small
      >
    </div>
    <dl class="stats" :class="{ final: finalSummary }">
      <div
        v-for="[name, value, unit] in [
          ['선배들의 온기', m.total, '원'],
          [
            demo || showClosedActions ? '응원의 손길' : '응원을 받은 후배',
            m.count,
            '건',
          ],
          ...(finalSummary ? [] : [['손길을 기다리는 후배', m.waiting, '건']]),
        ]"
        :key="name"
      >
        <dt>{{ name }}</dt>
        <dd
          :style="unit === '원' ? { '--total-width': totalWidth } : undefined"
        >
          {{ (value ?? 0).toLocaleString("ko-KR") }}<small>{{ unit }}</small>
        </dd>
      </div>
    </dl>
  </div>
  <slot name="lists">
    <HomeLists
      v-if="m.publicLists || (!m.ended && m.publicCarpools)"
      :lists="lists"
      :member="m"
      @send="(...args: unknown[]) => emit('send', ...args)"
      :can-sponsor="!!m.booking && (!m.role || m.role === 'alumni')"
      @sponsor="$emit('go', 'alumni')"
    />
  </slot>
  <slot />
</template>

<style scoped>
.stats.final {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.stats.final div:first-child {
  grid-column: auto;
}
.stats.final div + div {
  border-left: 1px solid var(--line);
}
.stats div {
  min-width: 0;
  align-content: center;
}
.stats div:first-child {
  container-type: inline-size;
}
.stats div:first-child dd {
  font-size: min(clamp(32px, 3.5vw, 42px), calc(86cqi / var(--total-width)));
  line-height: 1.1;
  white-space: nowrap;
  font-weight: 740;
}
.stats div:first-child small {
  font-size: 0.48em;
  margin-left: 0.16em;
  font-weight: 620;
}
</style>
