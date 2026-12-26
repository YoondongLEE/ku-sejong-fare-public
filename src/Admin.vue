<script setup lang="ts">
import { receiptDate } from "./travel";
import { reportReasons } from "./reportReasons";
import PostNotes from "./PostNotes.vue";
import Report from "./Report.vue";
import { koreanTime } from "./deadlines";
import AutoReview from "./AutoReview.vue";
const selectedFile = ref("");
const viewed = ref(new Set<string>());
const reviewedFiles = (q: any) =>
  q.files?.length && q.files.every((obj: string) => viewed.value.has(obj));
const issues = ref(new Map<string, string>());
const issue = (q: any) =>
  q.files
    ?.map((obj: string) => props.m.serverOCR?.issues?.[obj])
    .find(Boolean) ||
  issues.value.get([q.kind, q.ref, q.created, q.id].join("/"));
import Quota from "./Quota.vue";
import { ref, computed, watch } from "vue";
import { demo, api } from "./api";
const props = defineProps<{ m: any }>();
const emit = defineEmits(["send", "refresh"]);
const server = computed(() => props.m.serverOCR);
const limitReached = computed(
  () =>
    server.value?.attempts >= server.value?.limit ||
    Date.now() >= Date.parse(server.value?.stop_at),
);
const offline = computed(
  () =>
    !server.value?.last_seen ||
    Date.now() - Date.parse(server.value.last_seen) > 180000,
);
function toggleReview() {
  if (
    server.value.enabled ||
    confirm(
      "대기 중이거나 새로 접수된 자격 인증을 자동 심사합니다. 조건을 충족하면 즉시 승인되며 되돌리기 어렵습니다. 시작하시겠습니까?",
    )
  )
    emit("send", "scanSwitch", { enabled: !server.value.enabled });
}
const labels: Record<string, string> = {
  student: "재학생 인증",
  alumni: "졸업생 인증",
  request: "송금 확인",
};
const queueLabel = (q: any) =>
  q.kind === "verify"
    ? (labels[q.details?.role] ?? "자격 인증")
    : q.kind === "report"
      ? "신청 신고"
      : labels[q.kind];
const filter = ref("전체"),
  photo = ref(""),
  error = ref("");
const queue = computed(() =>
  [
    ...(props.m.reports || []).map((r: any) => ({
      ...r,
      kind: "report",
      ref: r.reportId,
      details: r,
    })),
    ...props.m.queue,
  ].filter(
    (q: any) =>
      filter.value === "전체" ||
      (filter.value === "직접 검토" && !!issue(q)) ||
      (filter.value === "신고"
        ? q.kind === "report" || q.details?.status === "DISPUTED"
        : queueLabel(q) === filter.value),
  ),
);
const isStudent = (q: any) =>
  q.kind === "verify" && q.details.role === "student";
const usesNumber = (q: any) =>
  isStudent(q) || (q.kind === "verify" && q.details.proof === "kupid");
const needsNewProof = (q: any) => q.details.proof !== "kupid";
const excluded = (q: any) =>
  /^(대학원 과정|주민등록번호 항목)/.test(issue(q) || "");
function canApprove(q: any) {
  if (q.kind !== "verify") return false;
  if (!reviewedFiles(q)) return false;
  if (!usesNumber(q)) return true;
  return (
    (demo || props.m.certificateReviewVersion === 4) &&
    q.files.length === 1 &&
    !needsNewProof(q) &&
    !excluded(q) &&
    q.details.known &&
    !q.details.conflict &&
    !q.duplicate
  );
}
function review(q: any, approve: boolean) {
  if (approve && !canApprove(q)) return;
  if (q.kind !== "verify") return;
  const kupidApproval = approve && usesNumber(q);
  const reason = approve ? "" : prompt("보완 사유 (개인정보 제외)");
  if (!approve && !reason) return;
  const { kind, id, ref, created } = q;
  photo.value = "";
  emit("send", "review", {
    kind,
    id,
    ref,
    created,
    approve,

    reason,
    ...(kupidApproval ? { kupidReviewed: true, obj: q.files[0] } : {}),
  });
}
const numberNote = ref("");
let inspection = 0;
function closeProof() {
  inspection++;
  selectedFile.value = photo.value = error.value = numberNote.value = "";
}
watch(queue, () => {
  if (
    selectedFile.value &&
    !queue.value.some((q: any) => q.files?.includes(selectedFile.value))
  )
    closeProof();
});
async function inspect(q: any, obj: string) {
  closeProof();
  const current = inspection;
  const showSubmittedNumber =
    usesNumber(q) && !needsNewProof(q) && q.details.known;
  try {
    const result = await api("file", { obj, showSubmittedNumber });
    if (inspection !== current) return;
    selectedFile.value = obj;
    if (showSubmittedNumber) {
      numberNote.value = result.submittedNumber
        ? "신청자가 입력한 학번 · " + result.submittedNumber
        : result.numberUnavailable
          ? "입력 학번을 불러오지 못했습니다. 증빙을 다시 열어 주세요."
          : "기존 신청이라 입력한 학번을 표시할 수 없습니다. 증빙의 학번을 확인해 주세요.";
    }
    photo.value = demo ? "demo" : result.image;
    if (demo) viewed.value.add(obj);
  } catch (e) {
    if (inspection !== current) return;
    error.value = e instanceof Error ? e.message : "파일을 열 수 없습니다.";
  } finally {
    emit("refresh");
  }
}
function resolveReport(q: any, resolution: "remove" | "dismiss") {
  const msg =
    resolution === "dismiss"
      ? "신고를 기각하고 게시를 재개하시겠습니까?"
      : q.status === "RECEIVED"
        ? "수령 기록은 유지하고 공개 글과 학과·학번을 삭제하시겠습니까?"
        : "게시를 중단하고 신청자에게 다시 제출하도록 안내하시겠습니까?";
  if (confirm(msg))
    emit("send", "resolveReport", {
      id: q.id,
      reportId: q.reportId,
      resolution,
    });
}
function confirmFlag(i: number) {
  return confirm(
    ["신청 접수 기능", "후원 예약 기능", "계좌 열람 기능"][i] +
      (props.m.flags[i] ? "을 중지하시겠습니까?" : "을 여시겠습니까?"),
  );
}
function resolve(q: any) {
  if (
    confirm(
      "양측 모두 송금이 이루어지지 않았다고 확인했습니까? 이전 예약을 종료하고 새 예약을 허용합니다.",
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
      <p>누적 업로드 {{ m.uploads }} / {{ m.budget }}장</p>
      <p>삭제 대기 {{ m.jobs }}건 (예약 포함) · 그중 실패 {{ m.failed }}건</p>
      <button v-if="m.failed" @click="emit('send', 'retry', {})">
        삭제 재시도
      </button>
      <p v-if="!demo">후원 마감 · {{ koreanTime(m.deadline) }}</p>
      <p v-if="!demo">심사 이의 신청 기한 · {{ koreanTime(m.deadline, 5) }}</p>
      <p v-if="!demo">증빙·계좌 최종 파기 시작 · {{ koreanTime(m.purge) }}</p>
      <p class="note" v-if="!demo && !m.policy">
        개인정보 처리 안내를 확정하기 전에는 접수·예약·계좌 열람을 열 수
        없습니다.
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
          {{ m.queue.filter((q: any) => issue(q)).length }}건
        </p>
        <p>
          관리자 화면을 닫아도 서버가 1분마다 자격 인증 대기 건을 확인합니다.
          조건을 충족하면 바로 승인합니다. 사진의 진위와 사후 환불 여부는 판별할
          수 없습니다.
        </p>
        <p>
          판독 시도 {{ server.attempts.toLocaleString() }} /
          {{ server.limit.toLocaleString() }}장 (재시도 포함) · 자동 심사 종료
          예정 {{ koreanTime(server.stop_at) }}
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
    <div class="between">
      <h2>검토 목록 {{ queue.length }}건</h2>
      <select style="width: auto" aria-label="검토 목록 필터" v-model="filter">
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
        <b>{{ queueLabel(q) }} · #{{ q.id || q.ref.slice(0, 6) }}</b
        ><small
          >{{ Math.floor((Date.now() - Date.parse(q.created)) / 60000) }}분
          경과</small
        >
      </div>
      <p v-if="q.kind === 'verify'">
        {{ q.details.name }} · {{ q.details.department }} ·
        {{
          !usesNumber(q)
            ? "졸업증명서"
            : q.details.known
              ? "학번 입력됨"
              : "학번 확인 필요"
        }}
      </p>
      <p v-if="q.kind === 'verify' && q.details.role === 'alumni'">
        <template v-if="usesNumber(q)"
          >KUPID 학적정보에서 학사과정, 이름, 학번, 학과와 학년·학기 옆 ‘졸업’
          표시를 확인합니다. 졸업유예와 졸업예정은 제외합니다.</template
        >
        <template v-else
          >졸업증명서에서 학교명·제목·성명·소속을 확인합니다. 졸업장은 인정하지
          않습니다.</template
        >
      </p>
      <p v-if="isStudent(q)">
        KUPID 학적정보에서 학사과정, 성명, 학과와
        재학·휴학·수료·초과학기·졸업유예 여부를 확인합니다. 대학원 과정은 승인할
        수 없습니다.
      </p>
      <template v-if="q.kind === 'report'">
        <p class="note">
          {{ reportReasons[q.category] }}
          <span v-if="q.detail">· {{ q.detail }}</span>
        </p>
        <p>
          {{
            q.status === "RECEIVED"
              ? "지원 완료 · 공개 글 숨김"
              : "신규 예약 중지"
          }}
        </p>
        <PostNotes :student="q.studentPost" :sponsor="q.sponsorPost" />
      </template>
      <p v-if="q.kind !== 'verify'">
        {{ q.details.direction }} · {{ q.details.amount.toLocaleString() }}원
      </p>
      <p v-for="l in q.details?.legs">
        {{ l.method }} ·
        <span v-if="l.paidAt" class="keep"
          >{{ receiptDate(l.method, l.paidAt) }} ·
        </span>
        {{ l.route }} · {{ l.won.toLocaleString() }}원
      </p>
      <p v-if="issue(q)" class="note">직접 검토 · {{ issue(q) }}</p>
      <p v-else-if="!demo && q.kind === 'verify'">
        {{
          server &&
          (!server.enabled ||
            limitReached ||
            offline ||
            !m.flags[0] ||
            m.quotaLocked ||
            m.ended)
            ? "심사 대기 중"
            : "자동 심사 결과 대기 중"
        }}
      </p>
      <strong v-if="q.duplicate || q.details?.conflict"
        >중복 의심 · 원본 확인 필요</strong
      >
      <div class="flex flex-wrap gap-2">
        <button
          v-for="(o, i) in q.files"
          :disabled="m.quotaLocked"
          @click="inspect(q, o)"
        >
          증빙 {{ Number(i) + 1 }}{{ viewed.has(o) ? " · 열람함" : "" }}
        </button>
      </div>
      <div v-if="q.kind === 'report'" class="pair">
        <button @click="resolveReport(q, 'dismiss')">신고 기각</button>
        <button class="primary" @click="resolveReport(q, 'remove')">
          {{ q.status === "RECEIVED" ? "공개 글 삭제" : "게시 중단" }}
        </button>
      </div>
      <button v-else-if="q.details?.status === 'DISPUTED'" @click="resolve(q)">
        신고 · 양측 미송금 확인 후 재개
      </button>
      <button
        v-else-if="['REVEALED', 'SENT'].includes(q.details?.status)"
        @click="emit('send', 'dispute', { id: q.id, rid: q.details.rid })"
      >
        열람·송금 후 이탈 신고
      </button>
      <template v-else>
        <template v-if="usesNumber(q)">
          <small v-if="q.details.conflict || q.duplicate">
            중복 의심 건은 바로 승인할 수 없습니다.
          </small>
          <small v-else-if="!q.details.known"
            >신청자가 학번을 입력해야 합니다.</small
          >
          <small v-else-if="!demo && m.certificateReviewVersion !== 4">
            학적 심사 서버를 업데이트해야 합니다.
          </small>
          <small v-else-if="needsNewProof(q)"
            >기존 제출 건입니다. KUPID 학적정보 화면으로 보완을
            요청합니다.</small
          >
          <small v-else-if="excluded(q)"
            >해당 화면은 승인할 수 없습니다. 보완을 요청합니다.</small
          >
          <small v-else-if="!reviewedFiles(q)"
            >증빙을 열어 학적정보를 확인합니다.</small
          >
          <small v-else-if="q.details.idMatched"
            >학번이 일치합니다. ‘승인’을 누르면 즉시 처리됩니다.</small
          >
          <small v-else-if="q.details.idMatched === false">
            학번이 일치하지 않습니다. 직접 승인해도 신청자가 입력한 학번은
            변경되지 않습니다.
          </small>
          <small v-else>
            ‘승인’을 누르면 신청자가 입력한 학번으로 즉시 승인됩니다.
          </small>
        </template>
        <div class="pair">
          <button @click="review(q, false)">보완 요청</button>
          <button
            class="primary"
            :disabled="!canApprove(q)"
            @click="review(q, true)"
          >
            승인
          </button>
        </div>
      </template>
    </section>
    <div v-if="photo || error" class="overlay" @click="closeProof">
      <section>
        <p v-if="photo && numberNote" class="note" @click.stop>
          {{ numberNote }}
        </p>
        <img
          v-if="photo && photo !== 'demo'"
          :key="selectedFile"
          :src="photo"
          alt="심사 증빙"
          @load="viewed.add(selectedFile)"
          @error="
            closeProof();
            error = '증빙을 표시할 수 없습니다. 다시 열어 주시기 바랍니다.';
          "
        />
        <p v-else>
          {{ error || "가상 심사 자료 · 실제 이미지는 저장되지 않습니다." }}
        </p>
        <button>닫기</button>
      </section>
    </div>
  </div>
</template>
