<!-- 업로드 저장소 사용량과 한도 조정에 필요한 확인 절차를 보여 준다. -->
<script setup lang="ts">
import { computed } from "vue";
import { ShieldCheck, LockKeyhole } from "lucide-vue-next";
import { demo } from "../api";
export type Metric = {
  metric: "bytes" | "reads" | "writes";
  allowance: number;
  used: number;
  reserved: number;
  ceiling: number;
  lockId: string | null;
  lockedAt: string;
  approvedAt: string;
  next: number;
  attempted: number;
};
const props = defineProps<{ metrics: Metric[]; owner: boolean }>();
const emit = defineEmits(["send"]);
const labels = { bytes: "저장 용량", writes: "쓰기 작업", reads: "읽기 작업" };
const percent = (q: Metric) => (100 * q.used) / q.allowance;
const amount = (q: Metric, x: number) =>
  q.metric === "bytes"
    ? (x / 1e9).toLocaleString("ko-KR", { maximumFractionDigits: 5 }) + " GB"
    : x.toLocaleString("ko-KR") + "회";
const level = (q: Metric) =>
  q.lockId
    ? "잠김"
    : percent(q) >= 70
      ? "경고"
      : percent(q) >= 60
        ? "주의"
        : "정상";
const locked = computed(() => props.metrics.some((q) => q.lockId));
const date = (s: string) =>
  new Date(s).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

// 운영자가 변경할 저장소 한도를 확인하고 적용을 요청한다.
function approve(q: Metric) {
  const change = q.next > q.ceiling;
  const prompt =
    labels[q.metric] +
    " · " +
    (change
      ? q.ceiling + "%에서 " + q.next + "%로 차단 기준을 올리시겠습니까?"
      : q.next + "% 기준으로 잠금을 해제하시겠습니까?");
  if (
    !confirm(
      prompt +
        "\n사용량은 초기화되지 않습니다. 다른 앱을 포함한 계정 전체 사용량을 확인하시기 바랍니다. 잠긴 항목을 모두 승인해야 재개됩니다.",
    )
  )
    return;
  emit("send", "approveQuota", { lockId: q.lockId, ceiling: q.next });
}
</script>
<template>
  <section class="quota">
    <div class="between">
      <h2>R2 무료 한도</h2>
      <strong class="flex items-center gap-1"
        ><component :is="locked ? LockKeyhole : ShieldCheck" :size="18" />{{
          locked ? "보호 잠금" : "자동 차단 켜짐"
        }}</strong
      >
    </div>
    <p v-if="locked" class="note" role="alert">
      증빙 업로드와 열람을 중지했습니다. 사용량이 줄어도 소유자가 승인해야
      재개됩니다. 송금 완료·신고·삭제는 계속됩니다.
    </p>
    <div
      v-for="q in metrics"
      :key="q.metric"
      class="meter"
      :class="{ warn: percent(q) >= 60, high: percent(q) >= 70 || !!q.lockId }"
    >
      <div class="between">
        <b>{{ labels[q.metric] }}</b><b
          >{{ level(q) }} · {{ Math.floor(percent(q) * 100) / 100 }}%</b
        >
      </div>
      <div class="bar">
        <div :style="{ width: Math.min(100, percent(q)) + '%' }"></div>
        <i :style="{ left: q.ceiling + '%' }"></i>
      </div>
      <small class="between"
        ><span>{{ amount(q, q.used) }} / {{ amount(q, q.allowance) }}</span
        >차단 {{ q.ceiling }}%</small
      >
      <small v-if="q.reserved"
        >다른 앱 예비분 {{ amount(q, q.reserved) }} 포함</small
      >
      <template v-if="q.lockId">
        <small
          >{{ date(q.lockedAt) }} 잠금 · 요청 반영 시
          {{ amount(q, q.attempted) }}</small
        >
        <small v-if="!owner">지정된 소유자만 승인할 수 있습니다.</small>
        <small v-else-if="q.next > 95"
          >95% 보호 상한입니다. 사용량이 줄어든 뒤 승인할 수 있습니다.</small
        >
        <button class="primary" v-else @click="approve(q)">
          {{
            q.next > q.ceiling
              ? q.next + "%까지 추가 사용 승인"
              : q.next + "% 기준 재개 승인"
          }}
        </button>
      </template>
      <small v-else-if="q.approvedAt">최근 승인 {{ date(q.approvedAt) }}</small>
    </div>
    <small
      >{{
        demo
          ? "가상 사용량 · R2 연결 없음"
          : "이 앱의 추정치 · 계정 전체 청구량과 다를 수 있습니다."
      }}
      저장량은 삭제 확인 전까지, 작업은 오늘 포함 최근 32일(UTC)을
      집계합니다.</small
    >
    <button
      v-if="
        demo &&
        !locked &&
        metrics.some((q) => q.metric === 'reads' && q.ceiling === 80)
      "
      @click="emit('send', 'simulateLimit', {})"
    >
      데모 · 읽기 80% 잠금 체험
    </button>
  </section>
</template>
<style scoped>
.quota strong {
  font-size: 14px;
}
.meter {
  display: grid;
  gap: 7px;
  --fill: var(--ink);
}
.warn,
.high {
  --fill: var(--ku);
}
.high .bar {
  outline: 1px solid var(--ku);
  outline-offset: 2px;
}
.meter b:last-child {
  color: var(--fill);
  font-size: 14px;
}
.bar {
  position: relative;
  background: var(--line);
  border-radius: 6px;
  height: 9px;
}
.bar div {
  background: var(--fill);
  height: 100%;
  border-radius: 6px;
}
.bar i {
  position: absolute;
  width: 2px;
  top: -2px;
  bottom: -2px;
  background: var(--ink);
}
small {
  font-size: 13px;
}
</style>
