<script setup lang="ts">
import { koreanTime } from "./deadlines";
import {
  ArrowRight,
  ChevronRight,
  BookOpen,
  Megaphone,
  TicketCheck,
  HeartHandshake,
  Clock3,
} from "lucide-vue-next";
import { demo } from "./api";
defineProps<{ m: any }>();
defineEmits(["go"]);
</script>
<template>
  <div class="hero">
    <div class="status">
      <i></i
      >{{
        m.ended
          ? "접수 마감"
          : m.intake
            ? "신청 접수 중"
            : m.registration
              ? "사전등록 중"
              : "접수 대기"
      }}
    </div>
    <h1>고려대학교 세종캠퍼스<br /><em>교통비지원</em></h1>
    <p>동문 자율 운영 · 비공식 서비스</p>
  </div>
  <details class="notice">
    <summary class="between">
      <Megaphone /><strong>공지</strong
      ><span>{{
        demo
          ? "12월 27일 행사 교통비 지원 안내 (예시)"
          : m.venue || "행사 공고 확인 전입니다"
      }}</span
      ><ChevronRight />
    </summary>
    <p>
      {{
        demo
          ? "미확정 예시 · 12월 27일 13시 · 세종캠퍼스 교내 테니스장. 데모는 가상 접수 기간으로 운영합니다."
          : m.venue
      }}
      <a
        v-if="!demo && m.notice"
        :href="m.notice"
        rel="noopener"
        target="_blank"
        >행사 공고 보기</a
      >
    </p>
    <p v-if="!demo && m.closes">
      신청 마감
      {{
        new Date(m.closes).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
      }}
      (한국 시간)
    </p>
    <p v-if="m.ended">후원이 마감되었습니다.</p>
    <p v-else-if="!demo && m.venue && !m.closes">
      후원이 마감되면 신규 신청도 종료돼요.
    </p>
    <p v-if="!demo && !m.ended && m.venue && !m.deadline">
      후원 마감일은 아직 정해지지 않았어요.
    </p>
    <p v-if="!demo && m.deadline">
      후원 마감 · {{ koreanTime(m.deadline) }} (한국 시간)
    </p>
    <p v-if="m.registration && !m.intake && !m.ended">
      지금은 회원가입과 학적 인증을 할 수 있어요.
    </p>
    <p v-if="m.cap">1인당 왕복 합산 최대 {{ m.cap.toLocaleString() }}원</p>
    <p v-if="!demo && m.contact">문의 {{ m.contact }}</p>
  </details>
  <p class="note" v-if="!demo && m.registration && !m.intake && m.starts">
    현장 인증·교통비 신청·후원 예약은 {{ koreanTime(m.starts) }}(한국 시간)부터
    시작해요. 행사는 13시에 시작해요.
  </p>
  <p class="note">
    동문 후원으로 운영되어 지급이 보장되지 않아요. 후원 마감까지 매칭되지 않은
    신청은 종료됩니다.
  </p>
  <div class="actions">
    <button @click="$emit('go', 'student')">
      <span>재학생</span
      ><b
        >{{
          m.intake
            ? "교통비 신청하기"
            : m.registration
              ? "사전 인증하기"
              : "신청 안내 보기"
        }}
        <ArrowRight /></b
      ><TicketCheck class="art" />
    </button>
    <button @click="$emit('go', 'alumni')">
      <span>졸업생</span
      ><b>{{ m.booking ? "동문 후원하기" : "후원 내역 보기" }} <ArrowRight /></b
      ><HeartHandshake class="art" />
    </button>
  </div>
  <div class="between stattitle">
    <h2>교통비 지원 현황</h2>
    <small class="flex items-center gap-1"
      ><Clock3 :size="14" /> 수령 확인 기준</small
    >
  </div>
  <div class="stats">
    <div>
      <span>누적 지원금</span
      ><b>{{ (m.total ?? 0).toLocaleString() }}<small>원</small></b>
    </div>
    <div>
      <span>지원 완료</span><b>{{ m.count ?? 0 }}<small>건</small></b>
    </div>
    <div>
      <span>매칭 대기</span><b>{{ m.waiting ?? 0 }}<small>건</small></b>
    </div>
  </div>
  <RouterLink class="guide between" to="/guide"
    ><BookOpen /><b>처음이신가요?</b><span>이용 안내</span><ChevronRight
  /></RouterLink>
</template>
