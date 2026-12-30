<!-- 운영자가 시작한 자동 심사에서 대기 중인 학적 증빙을 순서대로 확인한다. -->
<script setup lang="ts">
import { reviewKey as key, isStudentReview } from "./useReviewQueue";
import type { AdminData, ReviewItem } from "./types";
import { onUnmounted, ref, watch, computed } from "vue";
import { api, demo, actor } from "../api";
import { screen } from "../screen";
const props = defineProps<{ m: AdminData; issues: Map<string, string> }>();
const emit = defineEmits(["refresh"]);
const on = ref(false),
  approved = ref(0),
  status = ref("");
const queue = computed(() => props.m.queue.filter(isStudentReview));
const ready = computed(
  () =>
    !demo &&
    props.m.screenVersion === 2 &&
    !props.m.quotaLocked &&
    !props.m.ended,
);
let job = 0,
  worker: Awaited<ReturnType<typeof import("../screening/reader").reader>> | undefined;
let timer: ReturnType<typeof setTimeout>;

// 진행 중인 심사를 멈추고 판독 자원을 정리한다.
function stop(text = "자동 심사를 중지했습니다.") {
  ++job;
  on.value = false;
  clearTimeout(timer);
  status.value = text;
  worker?.stop();
  worker = undefined;
}
watch(ready, (v) => {
  if (!v && on.value) stop();
});
watch(actor, () => stop());
onUnmounted(() => stop());

// 사용자가 자동 심사를 켠 경우에만 대기열 처리를 시작한다.
async function start() {
  if (
    !ready.value ||
    on.value ||
    !confirm(
      "이 탭을 열어 둔 동안 판독 조건을 통과한 건은 바로 승인됩니다. 위조 증빙도 통과할 수 있습니다. 자동 심사를 시작하시겠습니까?",
    )
  )
    return;
  const version = ++job;
  on.value = true;
  approved.value = 0;
  const done = new Set<string>();
  const valid = () => job === version && ready.value && on.value;
  const later = (ms: number) => {
    if (valid()) timer = setTimeout(next, ms);
  };

  // 다음 증빙의 판독 결과로 승인 가능 여부와 직접 검토 사유를 구분한다.
  async function next() {
    if (!valid()) return;
    if (document.hidden) {
      status.value = "탭으로 돌아오면 계속합니다.";
      later(3000);
      return;
    }
    const q = queue.value.find(
      (x) => !done.has(key(x)) && !props.issues.has(key(x)),
    );
    if (!q) {
      status.value = "새 자격 인증을 기다리는 중";
      later(5000);
      return;
    }
    const k = key(q);
    if (
      q.duplicate ||
      q.details?.conflict ||
      !q.files?.length ||
      !q.details.known
    ) {
      props.issues.set(k, "중복 의심 또는 증빙 정보 부족");
      later(50);
      return;
    }
    status.value = "증빙 판독 중";
    let timeout = setTimeout(() => {
      if (valid()) {
        props.issues.set(k, "시간 초과");
        stop("판독 시간이 초과되어 중지했습니다.");
      }
    }, 100000);
    try {
      if (!worker) {
        const { reader } = await import("../screening/reader");
        if (!valid()) return;
        const w = await reader();
        if (!valid()) {
          await w.stop();
          return;
        }
        worker = w;
      }
      const scans = [];
      for (const obj of q.files) {
        if (!valid() || document.hidden) return;
        const { image } = await api("file", { obj });
        if (!valid()) return;
        scans.push(await worker.read(image));
      }
      if (!valid() || document.hidden) return;
      const result = screen(q, scans);
      if (result.issue) {
        props.issues.set(k, result.issue);
        return;
      }
      if (
        !queue.value.some(
          (x) => key(x) === k && !x.duplicate && !x.details?.conflict,
        )
      )
        return;
      const { kind, id, ref, created } = q;
      await api("review", {
        kind,
        id,
        ref,
        created,
        checkNumber: result.checkNumber,
        kupidReviewed: q.kind === "verify" && q.details.proof === "kupid",
        approve: true,
        reason: "AUTO_OCR_V2",
      });
      if (valid()) {
        done.add(k);
        approved.value++;
        emit("refresh");
      }
    } catch (e) {
      if (!valid()) return;
      const message = e instanceof Error ? e.message : "";
      props.issues.set(k, "자동 확인 실패 · 직접 검토 필요");
      if (!message.startsWith("입력값") && !message.startsWith("이미 처리"))
        stop(
          "판독 또는 연결 실패로 중지했습니다. 사용 한도와 인증 상태를 확인하시기 바랍니다.",
        );
    } finally {
      clearTimeout(timeout);
      if (valid()) {
        status.value = "다음 건 대기 중";
        later(1300 * (q.files.length + 1));
      }
    }
  }
  await next();
}
</script>
<template>
  <section class="stack">
    <h2>자동 심사</h2>
    <p>
      관리자 기기에서 사진의 글자를 읽고 조건을 충족한 건만 승인합니다. 사진의
      진위나 사후 환불 여부는 판별할 수 없습니다. 실제 이용 완료 표시가
      불분명하면 직접 검토 대상으로 남습니다. 중복 의심·판독 실패 건은 직접
      검토하시기 바랍니다.
    </p>
    <p v-if="demo">데모에서는 가상 증빙을 직접 심사합니다.</p>
    <p v-else-if="m.screenVersion !== 2">
      DB 심사 설정을 먼저 적용하시기 바랍니다.
    </p>
    <template v-else>
      <p>
        <template v-if="!on">
          자격 인증은 검토 목록에 먼저 표시됩니다. ‘자동 심사 시작’을 누르면
          대기 중인 건과 새로 들어오는 건을 차례로 판독합니다.
        </template>
        이 탭을 보는 동안만 실행됩니다. 중지 전에 전송한 승인은 완료될 수
        있습니다.
      </p>
      <p aria-live="polite">
        {{ on ? "자동 심사 중" : "자동 심사 꺼짐" }} · 승인 {{ approved }}건 ·
        직접 검토
        {{ queue.filter((q: ReviewItem) => issues.has(key(q))).length }}건
      </p>
      <p v-if="status">{{ status }}</p>
      <button v-if="on" @click="stop()">자동 심사 중지</button>
      <button v-else :disabled="!ready" @click="start">자동 심사 시작</button>
    </template>
  </section>
</template>
