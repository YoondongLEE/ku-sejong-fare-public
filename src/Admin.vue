<script setup lang="ts">
import AutoReview from "./AutoReview.vue";
const issues = ref(new Map<string, string>());
const issue = (q: any) =>
  issues.value.get([q.kind, q.ref, q.created, q.id].join("/"));
import Quota from "./Quota.vue";
import { ref, computed } from "vue";
import { demo, api } from "./api";
const props = defineProps<{ m: any }>();
const emit = defineEmits(["send", "refresh"]);
const labels: Record<string, string> = {
  verify: "학적·졸업",
  attendance: "현장",
  request: "영수증",
};
const filter = ref("전체"),
  photo = ref(""),
  error = ref("");
const queue = computed(() =>
  props.m.queue.filter(
    (q: any) =>
      filter.value === "전체" ||
      (filter.value === "직접 검토" && !!issue(q)) ||
      (filter.value === "신고"
        ? q.details?.status === "DISPUTED"
        : labels[q.kind] === filter.value),
  ),
);
function review(q: any, approve: boolean) {
  const reason = approve ? "" : prompt("보완 사유 (개인정보 제외)");
  if (!approve && !reason) return;
  if (
    approve &&
    !confirm("증빙과 중복 여부를 확인했나요? 승인 후 되돌릴 수 없습니다.")
  )
    return;
  const { kind, id, ref, created } = q;
  const checkNumber =
    approve && q.details?.known && !demo
      ? prompt("증명서에서 확인한 학번을 입력하세요. 일치할 때만 승인됩니다.")
      : "";
  if (approve && q.details?.known && !demo && !checkNumber) return;
  photo.value = "";
  emit("send", "review", {
    kind,
    id,
    ref,
    created,
    approve,
    reason,
    checkNumber,
  });
}
async function inspect(obj: string) {
  try {
    const result = await api("file", { obj });
    photo.value = demo ? "demo" : result.image;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "파일을 열 수 없습니다.";
  } finally {
    emit("refresh");
  }
}
function resolve(q: any) {
  if (
    confirm(
      "양측에 미송금을 확인했습니까? 이전 예약을 종료하고 새 예약을 허용합니다.",
    )
  )
    emit("send", "unpaid", { id: q.id, rid: q.details.rid, both: true });
}
</script>
<template>
  <div class="stack">
    <Quota
      v-if="m.quota"
      :metrics="m.quota"
      :owner="m.quotaOwner"
      @send="(op: string, b: any) => emit('send', op, b)"
    />
    <section>
      <h2>운영 관리</h2>
      <p>업로드 {{ m.uploads }} / {{ m.budget }}장</p>
      <p>삭제 대기 {{ m.jobs }} · 실패 {{ m.failed }}</p>
      <button v-if="m.jobs" @click="emit('send', 'retry', {})">
        삭제 재시도
      </button>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="(k, i) in ['intake', 'booking', 'sharing']"
          @click="emit('send', 'pause', { [k]: !m.flags[i] })"
        >
          {{ ["접수", "예약", "계좌 열람"][i] }}
          {{ m.flags[i] ? "중지" : "재개" }}
        </button>
      </div>
    </section>
    <AutoReview :m="m" :issues="issues" @refresh="emit('refresh')" />
    <div class="between">
      <h2>검토 목록 {{ queue.length }}건</h2>
      <select style="width: auto" v-model="filter">
        <option
          v-for="x in ['전체', '직접 검토', ...Object.values(labels), '신고']"
        >
          {{ x }}
        </option>
      </select>
    </div>
    <p v-if="!queue.length">대기 중인 건이 없습니다.</p>
    <section v-for="q in queue" :key="q.created + q.ref + q.id">
      <div class="between">
        <b>{{ labels[q.kind] }} · #{{ q.id || q.ref.slice(0, 6) }}</b
        ><small
          >{{ Math.floor((Date.now() - Date.parse(q.created)) / 60000) }}분
          경과</small
        >
      </div>
      <p v-if="q.kind === 'verify'">
        {{ q.details.role === "student" ? "재학생" : "졸업생" }} ·
        {{ q.details.name }} · {{ q.details.department }} ·
        {{
          q.details.known
            ? "학번 입력됨"
            : "입학 " + q.details.year + "년 · 중복 수동 확인"
        }}
      </p>
      <p v-if="q.kind === 'attendance'">
        행사 표지와 장소, 촬영 시각을 확인하세요. 자동 심사 범위는 12월 27일
        09:00~28일 06:00입니다.
      </p>
      <p v-if="q.kind === 'request'">
        {{ q.details.direction }} · {{ q.details.amount.toLocaleString() }}원
      </p>
      <p v-for="l in q.details?.legs">
        {{ l.method }} · {{ l.route }} · {{ l.won.toLocaleString() }}원
      </p>
      <p v-if="issue(q)" class="note">{{ issue(q) }}</p>
      <strong v-if="q.duplicate || q.details?.conflict"
        >중복 의심 · 원본 확인 필요</strong
      >
      <div class="flex gap-2">
        <button
          v-for="(o, i) in q.files"
          :disabled="m.quotaLocked"
          @click="inspect(o)"
        >
          증빙 {{ Number(i) + 1 }}
        </button>
      </div>
      <button v-if="q.details?.status === 'DISPUTED'" @click="resolve(q)">
        신고 · 양측 미송금 확인 후 재개
      </button>
      <button
        v-else-if="['REVEALED', 'SENT'].includes(q.details?.status)"
        @click="emit('send', 'dispute', { id: q.id, rid: q.details.rid })"
      >
        열람·송금 후 이탈 신고
      </button>
      <div class="pair" v-else>
        <button @click="review(q, false)">보완 요청</button
        ><button class="primary" @click="review(q, true)">승인</button>
      </div>
    </section>
    <div v-if="photo || error" class="overlay" @click="photo = error = ''">
      <section>
        <img v-if="photo && photo !== 'demo'" :src="photo" alt="심사 증빙" />
        <p v-else>
          {{ error || "가상 심사 자료 · 실제 이미지는 저장되지 않습니다." }}
        </p>
        <button>닫기</button>
      </section>
    </div>
  </div>
</template>
