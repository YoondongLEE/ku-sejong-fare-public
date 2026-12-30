<!-- 증빙을 열람한 뒤 학적 심사, 신청 신고, 송금 분쟁을 각각 처리한다. -->
<script setup lang="ts">
import type { AdminData, ReviewItem } from "./types";
import { requestNumber } from "../shared/requestNumber";
import { reportReasons } from "../shared/reportReasons";
import PostNotes from "../funding/PostNotes.vue";

import { useProofReview } from "./useProofReview";
import AdminControls from "./AdminControls.vue";
import ReportDetails from "./ReportDetails.vue";
import {
  queueLabel,
  transferLabels,
  transferState,
  useReviewQueue,
} from "./useReviewQueue";
import { accountFixReasons } from "../funding/accountFixReasons";
import { demo } from "../api";
const props = defineProps<{ m: AdminData }>();
const emit = defineEmits(["send", "refresh"]);

const reviewQueue = useReviewQueue(props);
const {
  queue,
  tab,
  filter,
  issue,
  elapsed,
  lists,
  server,
  limitReached,
  offline,
} = reviewQueue;
const {
  selectedFile,
  viewed,
  reviewedFiles,
  photo,
  error,
  proofLabel,
  isStudent,
  needsNewProof,
  excluded,
  canApprove,
  review,
  numberNote,
  closeProof,
  inspect,
} = useProofReview(props, reviewQueue, emit);

// 일반 송금 건을 신고 대상으로 전환하고 검토 탭으로 이동한다.
function reportTransfer(q: ReviewItem) {
  if (
    confirm(
      requestNumber(q.id) +
        " · 미입금·오류 신고를 접수할까요? 실제 송금에 문제가 있을 때만 신고해 주세요. 접수하면 검토 목록으로 이동합니다.",
    )
  ) {
    emit("send", "dispute", { id: q.id, rid: q.details.rid });
    tab.value = "review";
  }
}

// 게시 중단과 신고 기각을 구분해 선택한 신청에 적용한다.
function resolveReport(q: ReviewItem, resolution: "remove" | "dismiss") {
  const msg =
    resolution === "dismiss"
      ? "신고를 기각하고 게시를 재개하시겠습니까?"
      : q.status === "RECEIVED"
        ? "지원 기록은 유지하고 공개 글과 학과·학번을 삭제하시겠습니까?"
        : "게시를 중단하고 신청자에게 다시 제출하도록 안내하시겠습니까?";
  if (confirm(msg))
    emit("send", "resolveReport", {
      id: q.id,
      reportId: q.reportId,
      resolution,
    });
}

// 분할 후원도 하나의 예약으로 식별할 수 있도록 표시한다.
function transferLabel(q: ReviewItem) {
  const d = q.details;
  if (!d.rid || d.amount == null) return requestNumber(q.id);
  return (
    requestNumber(q.id) +
    " · 예약 #" +
    d.rid.slice(0, 6) +
    " · " +
    (d.goal ? "분할 후원 " : "") +
    d.amount.toLocaleString("ko-KR") +
    "원"
  );
}

// 확인한 신고의 발생 시각과 예약을 함께 전송해 이후 신고와 구분한다.
function confirmPaid(q: ReviewItem) {
  const d = q.details;
  if (transferState(q) !== "disputed" || !d.dispute?.reportedAt) return;
  const result = d.goal
    ? "이 후원 금액만 반영합니다. 다른 후원과 신고는 그대로 유지됩니다."
    : "신고를 해제하고 지원 완료로 집계합니다.";
  if (
    confirm(
      transferLabel(q) +
        "\n\n신청자 계좌에 위 금액이 전액 입금된 것을 확인하셨나요?\n" +
        result +
        "\n처리한 운영자와 시각이 기록되며 되돌릴 수 없습니다.",
    )
  ) {
    emit("send", "receive", {
      id: q.id,
      rid: d.rid,
      kind: "dispute",
      approve: true,
      created: d.dispute.reportedAt,
    });
  }
}

// 양측의 미송금 확인을 전제로 선택한 예약만 종료한다.
function resolve(q: ReviewItem) {
  if (
    confirm(
      transferLabel(q) +
        "\n\n" +
        (q.details.fixReason
          ? "양측 모두 미송금을 확인했습니까? 계좌 수정 요청이 남아 있어 기존 계좌와 증빙을 삭제하며 학생이 다시 신청해야 합니다."
          : q.details.sent && q.details.goal
            ? "양측 모두 해당 금액을 송금하지 않았다고 확인했습니까? 이 후원만 제외하며, 이미 증빙이 삭제된 경우에는 재신청이 필요합니다."
            : q.details.sent
              ? "양측 모두 미송금을 확인했습니까? 기존 계좌와 증빙이 파기되어 학생이 다시 신청해야 합니다."
              : "양측 모두 송금이 이루어지지 않았다고 확인했습니까? 이전 예약을 종료하고 새 예약을 허용합니다."),
    )
  )
    emit("send", "unpaid", { id: q.id, rid: q.details.rid, both: true });
}
</script>
<template>
  <div class="stack">
    <AdminControls
      :m="m"
      :review="reviewQueue"
      @send="(op, b) => emit('send', op, b)"
      @refresh="emit('refresh')"
    />
    <div class="queue-switch" role="group" aria-label="관리 목록 선택">
      <button :aria-pressed="tab === 'review'" @click="tab = 'review'">
        검토 목록 <span>{{ lists.review.length }}</span>
      </button>
      <button :aria-pressed="tab === 'transfers'" @click="tab = 'transfers'">
        송금 현황 <span>{{ lists.transfers.length }}</span>
      </button>
      <button
        v-if="lists.auto.length"
        :aria-pressed="tab === 'auto'"
        @click="tab = 'auto'"
      >
        자동 심사 <span>{{ lists.auto.length }}</span>
      </button>
    </div>
    <div v-if="tab === 'review'" class="between queue-heading">
      <h2>검토 목록 {{ queue.length }}건</h2>
      <select style="width: auto" aria-label="검토 목록 필터" v-model="filter">
        <option
          v-for="x in [
            '전체',
            '직접 검토',
            '재학생 인증',
            '신고',
            transferLabels.disputed,
          ]"
          :key="x"
        >
          {{ x }}
        </option>
      </select>
    </div>
    <template v-else-if="tab === 'transfers'">
      <div class="transfer-filters" role="group" aria-label="송금 현황 필터">
        <button
          v-for="x in ['전체', transferLabels.sending, transferLabels.fix]"
          :key="x"
          :aria-pressed="filter === x"
          @click="filter = x"
        >
          {{ x }}
          {{
            lists.transfers.filter((q) => x === "전체" || queueLabel(q) === x)
              .length
          }}
        </button>
      </div>
      <small
        >후원자와 신청자가 처리 중입니다. 실제 입금 여부는 사이트에서 확인할 수
        없습니다.</small
      >
    </template>
    <h2 v-else>자동 심사 대기 {{ queue.length }}건</h2>
    <p v-if="!queue.length">
      {{
        filter !== "전체"
          ? "해당 조건의 건이 없습니다."
          : tab === "transfers"
            ? "진행 중인 송금이 없습니다."
            : "검토할 건이 없습니다."
      }}
    </p>
    <section
      v-for="q in queue"
      :key="[q.created, q.ref, q.id, q.details?.rid].join()"
      :data-transfer="transferState(q)"
    >
      <div class="between queue-heading">
        <b
          >{{ queueLabel(q) }} ·
          {{ q.id ? requestNumber(q.id) : "#" + q.ref.slice(0, 6) }}</b
        >
        <small>{{ elapsed(q) }}</small>
      </div>
      <strong v-if="transferState(q) === 'disputed'" class="transfer-detail"
        >운영자 조치 필요 · 양측에 송금 여부를 확인해 주세요.</strong
      >
      <p v-if="transferState(q) && q.details.fixReason" class="transfer-detail">
        수정 요청 사유 ·
        {{ accountFixReasons[q.details.fixReason] || "기타 계좌 오류" }}
        <span v-if="transferState(q) === 'fix'"
          >신청자가 계좌를 수정할 때까지 송금 완료 표시가 중지됩니다.</span
        >
      </p>
      <p v-else-if="transferState(q) === 'sending'" class="transfer-detail">
        {{
          q.details.status === "SENT"
            ? "후원자가 송금 완료를 표시했습니다. 신청자 확인을 기다리고 있습니다."
            : q.details.corrected
              ? "신청자가 계좌를 수정했습니다. 후원자의 송금 완료 표시를 기다리고 있습니다."
              : "후원자가 계좌를 열람했고 아직 송금 완료를 표시하지 않았습니다."
        }}
      </p>
      <p v-if="q.kind === 'verify'">
        {{ q.details.name }} · {{ q.details.department }} ·
        {{ q.details.known ? "학번 입력됨" : "학번 확인 필요" }}
      </p>
      <p v-if="isStudent(q)">
        KUPID 학적정보에서 성명, 학번, 학과와 학년·학기 옆 상태를 확인합니다.
        ‘재학’이면 과정 칸이 잘려도 됩니다. 휴학·수료·초과학기·졸업유예는
        학사과정까지 확인합니다. 대학원 과정은 승인할 수 없습니다.
      </p>
      <template v-if="q.kind === 'report'">
        <p class="note">
          {{ reportReasons[q.category ?? ""] }}
          <span v-if="q.detail">· {{ q.detail }}</span>
        </p>
        <p>
          {{
            q.status === "RECEIVED"
              ? "지원 완료 · 공개 글 숨김"
              : "신규 예약 중지"
          }}
        </p>
        <PostNotes
          :student="q.applicant ? null : q.studentPost"
          :sponsor="q.sponsorPost"
          :thanks="q.thanks"
        />
      </template>
      <ReportDetails :q="q" />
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
      <strong v-if="q.details?.conflict">이미 인증된 학번입니다.</strong>
      <strong v-else-if="q.duplicate"
        >이전에 제출된 증빙과 같은 이미지입니다.</strong
      >
      <small v-if="q.applicant && !q.files?.length">
        {{
          q.details.dispute?.sentAt
            ? "송금 완료 표시로 신청 증빙 열람이 종료됐습니다."
            : "열람 가능한 신청 증빙이 없습니다."
        }}
      </small>
      <div v-if="q.files?.length" class="flex flex-wrap gap-2">
        <button
          v-for="(o, i) in q.files"
          :key="o"
          :disabled="m.quotaLocked"
          @click="inspect(q, o)"
        >
          {{ proofLabel(q, o, Number(i))
          }}{{ viewed.has(o) ? " · 열람함" : "" }}
        </button>
      </div>
      <div v-if="q.kind === 'report'" class="pair">
        <button @click="resolveReport(q, 'dismiss')">신고 기각</button>
        <button class="primary" @click="resolveReport(q, 'remove')">
          {{ q.status === "RECEIVED" ? "공개 글 삭제" : "게시 중단" }}
        </button>
      </div>
      <div v-else-if="transferState(q) === 'disputed'" class="resolution">
        <small
          >실제 입금 여부를 확인한 뒤 선택하세요. 처리한 운영자와 시각이
          기록됩니다.</small
        >
        <div class="resolution-actions">
          <button
            type="button"
            class="paid"
            :disabled="!q.details.dispute?.reportedAt"
            @click="confirmPaid(q)"
          >
            {{
              q.details.goal
                ? "입금 확인 · 해당 후원 완료"
                : "입금 확인 · 지원 완료 처리"
            }}
          </button>
          <button type="button" class="unpaid" @click="resolve(q)">
            {{
              q.details.sent && q.details.goal
                ? "미송금 확인 · 해당 후원 제외"
                : q.details.sent || q.details.fixReason
                  ? "미송금 확인 · 재신청 처리"
                  : "미송금 확인 · 매칭 재개"
            }}
          </button>
        </div>
        <small v-if="!q.details.dispute?.reportedAt"
          >신고 정보를 불러오지 못했습니다. 새로고침해 주세요.</small
        >
      </div>
      <button
        v-else-if="transferState(q)"
        class="transfer-report"
        @click="reportTransfer(q)"
      >
        문제 발생 시 신고
      </button>
      <template v-else>
        <template v-if="isStudent(q)">
          <small v-if="q.details.conflict">
            기존 인증 계정과 학번을 확인해 주세요. 같은 학번은 두 번 승인할 수
            없습니다.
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
          <small
            v-else-if="q.duplicate && !demo && m.manualDuplicateVersion !== 1"
          >
            중복 증빙을 직접 승인하려면 심사 서버 업데이트가 필요합니다.
          </small>
          <small v-else-if="!reviewedFiles(q)"
            >증빙을 열어 학적정보를 확인합니다.</small
          >
          <small v-else-if="q.duplicate">
            {{
              q.details.idMatched === false
                ? "학번 불일치가 감지됐습니다. "
                : ""
            }}원본과 신청 정보가 일치하고 중복 지원이 아닌 경우에만 직접
            승인하세요.
          </small>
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
            {{
              isStudent(q) && q.duplicate && !q.details.conflict
                ? "직접 승인"
                : "승인"
            }}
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
<style scoped src="../styles/Admin.css"></style>
