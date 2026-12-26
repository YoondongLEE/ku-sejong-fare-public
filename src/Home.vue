<script setup lang="ts">
import { travelWindow } from "./travel";
import { computed, ref } from "vue";
import { ArrowRight, ChevronDown, ZoomIn, X } from "lucide-vue-next";
import HomeLists from "./HomeLists.vue";
import { demo } from "./api";
import { displayTime } from "./deadlines";
const props = defineProps<{ m: any }>();
const emit = defineEmits(["go", "send"]);
const poster = ref<HTMLDialogElement>();
const status = computed(() =>
  props.m.ended
    ? "접수 마감"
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
const posterText =
  "民族高大. 고대의 기개로 세종의 정신으로. 이 탁류의 역사를 정화시키지 못한다면 우리는 후세의 영원한 저주를 면치 못하리라. 고려대학교 세종캠퍼스 학생총회";
</script>

<template>
  <div class="cover">
    <figure>
      <button
        class="poster"
        aria-label="학생총회 포스터 크게 보기"
        @click="poster?.showModal()"
      >
        <img
          src="/sejong-assembly.jpg"
          :alt="posterText"
          width="1280"
          height="960"
          fetchpriority="high"
        />
      </button>
      <figcaption>
        <button @click="poster?.showModal()">
          <ZoomIn :size="15" /> 포스터 크게 보기
        </button>
      </figcaption>
    </figure>
    <div class="invitation">
      <div class="status">
        <span>{{ status }}</span>동문 자율 운영
      </div>
      <h1>세종캠퍼스 학생총회<br /><em>교통비 지원</em></h1>
      <p class="intro">총회에 참석하는 후배들의 교통비를 동문이 지원합니다.</p>
      <dl class="schedule">
        <div v-if="event.date">
          <dt>{{ event.place ? "총회 일시" : "총회 안내" }}</dt>
          <dd>{{ event.date }}</dd>
        </div>
        <div v-if="event.place">
          <dt>장소</dt>
          <dd>{{ event.place }}</dd>
        </div>
        <div>
          <dt>이용일</dt>
          <dd>
            <span class="keep">{{ travelWindow }}</span> · 왕복 지원
          </dd>
        </div>
        <div v-if="!demo && m.starts && !m.ended">
          <dt>신청·후원</dt>
          <dd>{{ displayTime(m.starts) }}부터</dd>
        </div>
        <div v-if="m.cap">
          <dt>지원 한도</dt>
          <dd>
            1인당 왕복 최대 <b>{{ m.cap.toLocaleString("ko-KR") }}원</b>
          </dd>
        </div>
        <div v-if="m.verifiedCounts">
          <dt>인증 완료</dt>
          <dd class="verified-counts">
            <span
              >재학생
              <b
                >{{ m.verifiedCounts.students.toLocaleString("ko-KR") }}명</b
              ></span
            >
            <span
              >졸업생
              <b
                >{{ m.verifiedCounts.alumni.toLocaleString("ko-KR") }}명</b
              ></span
            >
          </dd>
        </div>
      </dl>
      <div class="actions">
        <button class="primary" @click="$emit('go', 'student')">
          <span>재학생</span>
          <b
            >{{
              m.intake
                ? "교통비 신청하기"
                : m.ended ||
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
                : m.registration && !m.intake && !m.role
                  ? "사전 인증하기"
                  : "후원 내역 보기"
            }}
            <ArrowRight
          /></b>
        </button>
      </div>
      <small
        >학부생만 교통비를 신청할 수 있습니다.<br />휴학생, 수료생, 초과학기생,
        졸업유예생도 <span class="keep">‘재학생’을 선택합니다.</span></small
      >
    </div>
  </div>
  <div class="ledger">
    <div class="ledger-title">
      <h2>교통비 지원 현황</h2>
      <small>수령 확인 기준</small>
    </div>
    <dl class="stats" :class="{ large: m.total >= 1000000 }">
      <div
        v-for="[name, value, unit] in [
          ['누적 지원금', m.total, '원'],
          ['지원 완료', m.count, '건'],
          ['매칭 대기', m.waiting, '건'],
        ]"
        :key="name"
      >
        <dt>{{ name }}</dt>
        <dd>
          {{ (value ?? 0).toLocaleString("ko-KR") }}<small>{{ unit }}</small>
        </dd>
      </div>
    </dl>
  </div>
  <HomeLists
    v-if="m.publicLists"
    :lists="m.publicLists"
    :member="m"
    @send="(...args: any[]) => emit('send', ...args)"
    :can-sponsor="m.booking && (!m.role || m.role === 'alumni')"
    @sponsor="$emit('go', 'alumni')"
  />
  <div class="help-lines">
    <details>
      <summary>신청 및 후원 기간 <ChevronDown :size="18" /></summary>
      <p v-if="m.registration && !m.intake">
        지금은 회원가입과 사전 인증이 가능합니다.
        <template v-if="m.starts"
          >교통비 신청, 후원 예약은 {{ displayTime(m.starts) }}부터
          가능합니다.</template
        >
      </p>
      <p v-if="m.closes">신청 마감 · {{ displayTime(m.closes) }}</p>
      <p v-if="m.ended">후원이 마감되었습니다.</p>
      <p v-else-if="!m.deadline">후원 마감일은 추후 공지합니다.</p>
      <p v-else>후원 마감 · {{ displayTime(m.deadline) }}</p>
      <p v-if="!m.closes">후원이 마감되면 신규 신청도 종료됩니다.</p>
    </details>
    <RouterLink to="/guide"
      >신청 및 후원 방법 <ArrowRight :size="18"
    /></RouterLink>
  </div>
  <p class="terms">
    후원 마감까지 동문과 연결되지 않으면 교통비를 지원받을 수 없습니다.
  </p>
  <dialog
    ref="poster"
    aria-label="고려대학교 세종캠퍼스 학생총회 포스터"
    @click.self="poster?.close()"
  >
    <button aria-label="닫기" @click="poster?.close()"><X :size="24" /></button>
    <img
      src="/sejong-assembly.jpg"
      :alt="posterText"
      width="1280"
      height="960"
    />
  </dialog>
</template>
