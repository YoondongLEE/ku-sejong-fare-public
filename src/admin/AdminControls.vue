<!-- 운영 상태와 자동 심사 설정을 표시하고 변경 요청은 상위 화면에 위임한다. -->
<script setup lang="ts">
import type { AdminData } from "./types";
import Report from "../shared/Report.vue";
import { koreanTime } from "../home/deadlines";
import AutoReview from "./AutoReview.vue";
import Quota from "../shared/Quota.vue";

import { demo } from "../api";
import type { useReviewQueue } from "./useReviewQueue";
const props = defineProps<{
  m: AdminData;
  review: ReturnType<typeof useReviewQueue>;
}>();
const { issues, issue, server, limitReached, offline } = props.review;
const emit = defineEmits(["send", "refresh"]);

// 자동 심사를 시작하기 전에 즉시 승인될 수 있음을 확인한다.
function toggleReview() {
  if (!server.value) return;
  if (
    server.value.enabled ||
    confirm(
      "대기 중이거나 새로 접수된 자격 인증을 자동 심사합니다. 조건을 충족하면 즉시 승인되며 되돌리기 어렵습니다. 시작하시겠습니까?",
    )
  )
    emit("send", "scanSwitch", { enabled: !server.value.enabled });
}

// 접수·예약·계좌 열람 중 선택한 기능의 변경만 확인한다.
function confirmFlag(i: number) {
  return confirm(
    ["신청 접수 기능", "후원 예약 기능", "계좌 열람 기능"][i] +
      (props.m.flags[i] ? "을 중지하시겠습니까?" : "을 여시겠습니까?"),
  );
}
</script>
<template>
  <Quota
    v-if="m.quota"
    :metrics="m.quota"
    :owner="m.quotaOwner"
    @send="(op: string, b: unknown) => emit('send', op, b)"
  />
  <section>
    <h2>운영 관리</h2>
    <p>누적 업로드 {{ m.uploads }} / {{ m.budget }}장</p>
    <p>삭제 대기 {{ m.jobs }}건 (예약 포함) · 그중 실패 {{ m.failed }}건</p>
    <button v-if="m.failed" @click="emit('send', 'retry', {})">
      삭제 재시도
    </button>
    <p v-if="!demo">후원 마감 · {{ koreanTime(m.deadline) }}</p>
    <p v-if="!demo">심사 이의 신청 기한 · {{ koreanTime(m.deadline, 5) }}</p>
    <p v-if="!demo">증빙·계좌 최종 파기 시작 · {{ koreanTime(m.purge) }}</p>
    <p class="note" v-if="!demo && !m.policy">
      개인정보 처리 안내를 확정하기 전에는 접수·예약·계좌 열람을 열 수 없습니다.
    </p>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="(k, i) in ['intake', 'booking', 'sharing']"
        :disabled="!demo && (!m.policy || m.ended)"
        @click="confirmFlag(i) && emit('send', 'pause', { [k]: !m.flags[i] })"
      >
        {{ ["접수", "예약", "계좌 열람"][i] }}
        {{ m.flags[i] ? "중지" : "재개" }}
      </button>
    </div>
  </section>
  <Report v-if="m.stats" :m="m" />
  <section v-if="server" class="stack">
    <h2>서버 자동 심사</h2>
    <p v-if="server.unavailable" class="note">
      서버 상태를 확인할 수 없습니다. 검토 목록에서 직접 심사할 수 있습니다.
    </p>
    <template v-else>
      <p aria-live="polite">
        {{
          limitReached
            ? "자동 심사 한도 도달"
            : m.ended
              ? "후원 마감"
              : !server.enabled
                ? "자동 심사 꺼짐"
                : !m.flags[0] || m.quotaLocked
                  ? "자동 심사 일시 정지"
                  : offline
                    ? "서버 연결 확인 필요"
                    : "자동 심사 중"
        }}
        · 누적 자동 승인 {{ server.approved }}건 · 직접 검토
        {{ m.queue.filter((q) => issue(q)).length }}건
      </p>
      <p>
        관리자 화면을 닫아도 서버가 1분마다 자격 인증 대기 건을 확인합니다.
        조건을 충족하면 바로 승인합니다. 사진의 진위와 사후 환불 여부는 판별할
        수 없습니다.
      </p>
      <p>
        판독 시도 {{ server.attempts.toLocaleString("ko-KR") }} /
        {{ server.limit.toLocaleString("ko-KR") }}장 (재시도 포함) · 자동 심사
        종료 예정 {{ koreanTime(server.stop_at) }}
      </p>
      <p>
        최근 서버 연결 ·
        {{ server.last_seen ? koreanTime(server.last_seen) : "연결 대기 중" }}
      </p>
      <p class="note" v-if="limitReached || offline">
        판독이 지연되거나 중지된 경우 직접 검토할 수 있습니다. 자동 심사 중지
        자체는 접수에 영향을 주지 않습니다.
      </p>
      <button
        :disabled="
          !server.enabled &&
          (m.ended || limitReached || offline || m.quotaLocked || !m.flags[0])
        "
        @click="toggleReview"
      >
        {{ server.enabled ? "서버 자동 심사 중지" : "서버 자동 심사 시작" }}
      </button>
    </template>
  </section>
  <AutoReview v-else :m="m" :issues="issues" @refresh="emit('refresh')" />
</template>
