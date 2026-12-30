// 관리자 탭별 대상, 경과 시간과 판독기 상태를 같은 조회 결과에서 계산한다.
import type { AdminData, ReviewItem } from "./types";
import { ref, computed, watch, onMounted, onUnmounted } from "vue";

// 같은 종류의 재접수도 이전 검토 사유를 이어받지 않도록 접수 시각까지 사용한다.
export const reviewKey = (q: ReviewItem) =>
  [q.kind, q.ref, q.created, q.id].join("/");
export const isStudentReview = (q: ReviewItem) =>
  q.kind === "verify" && q.details.role === "student";
export interface AdminState {
  readonly m: AdminData;
}

/** 계좌를 열고 정상 송금 중인 건과 운영자 개입이 필요한 신고를 구분한다. */
export function transferState(q: ReviewItem) {
  if (q.kind !== "request") return;
  if (q.details.status === "DISPUTED") return "disputed";
  if (q.details.status === "REVEALED" && q.details.fixReason) return "fix";
  if (["REVEALED", "SENT"].includes(q.details.status ?? "")) return "sending";
}
export const transferLabels = {
  disputed: "미입금·오류 신고",
  fix: "계좌 수정 대기",
  sending: "송금 진행 중",
};

// 송금 상태가 있는 경우 일반 요청 종류보다 우선해 표시한다.
export function queueLabel(q: ReviewItem) {
  const state = transferState(q);
  if (state) return transferLabels[state];
  if (q.kind === "report") return "신청 신고";
  if (q.kind === "attendance") return "참석 인증";
  return "재학생 인증";
}

/** 서버의 마지막 응답 시각을 기준으로 자동 심사 가능 여부와 목록을 함께 계산한다. */
export function useReviewQueue(props: AdminState) {
  const issues = ref(new Map<string, string>());
  const issue = (q: ReviewItem) =>
    q.files
      ?.map((obj: string) => props.m.serverOCR?.issues?.[obj])
      .find(Boolean) || issues.value.get(reviewKey(q));
  const server = computed(() => props.m.serverOCR);
  const now = ref(Date.now());
  let timer: number;
  let offset = 0;
  watch(
    () => props.m.serverTime,
    (time) => {
      const local = Date.now();
      offset = (time ?? local) - local;
      now.value = local + offset;
    },
    { immediate: true },
  );
  onMounted(() => {
    timer = window.setInterval(() => {
      now.value = Date.now() + offset;
    }, 15000);
  });
  onUnmounted(() => window.clearInterval(timer));
  const limitReached = computed(
    () =>
      !!server.value &&
      (server.value.attempts >= server.value.limit ||
        now.value >= Date.parse(server.value.stop_at)),
  );
  const offline = computed(
    () =>
      !server.value?.last_seen ||
      now.value - Date.parse(server.value.last_seen) > 180000,
  );

  // 서버 시각을 기준으로 대기한 시간을 계산한다.
  function elapsed(q: ReviewItem) {
    const state = transferState(q);
    const at =
      state === "disputed"
        ? q.details.dispute?.reportedAt
        : state
          ? q.details.openedAt
          : q.created;
    const minutes = Math.max(
      0,
      Math.floor((now.value - Date.parse(at ?? "")) / 60000),
    );
    const event =
      state === "disputed" || q.kind === "report"
        ? "신고"
        : state
          ? "계좌 열람"
          : "접수";
    if (!Number.isFinite(minutes)) return event + " 시각 확인 불가";
    return event + " 후 " + (minutes ? minutes + "분 경과" : "1분 미만");
  }
  const tab = ref<"review" | "transfers" | "auto">("review");
  const filter = ref("전체");
  // 일반 송금 건은 신고와 분리하고 미입금 신고를 검토 목록 맨 앞에 둔다.
  const lists = computed(() => {
    const groups = {
      review: [] as ReviewItem[],
      transfers: [] as ReviewItem[],
      auto: [] as ReviewItem[],
    };
    const automatic =
      server.value?.enabled &&
      !server.value.unavailable &&
      !offline.value &&
      !limitReached.value &&
      props.m.flags[0] &&
      !props.m.quotaLocked &&
      !props.m.ended;
    for (const q of [
      ...(props.m.reports || []).map((r) => ({
        ...r,
        kind: "report",
        ref: r.reportId,
        details: r,
      })),
      ...props.m.queue
        .filter(
          (q: ReviewItem) =>
            q.kind !== "verify" || q.details.role === "student",
        )
        .map((q: ReviewItem) =>
          q.kind === "request" && q.details?.status === "DISPUTED"
            ? { ...q, applicant: q.details.dispute?.applicant }
            : q,
        ),
    ]) {
      const state = transferState(q);
      if (state === "sending" || state === "fix") groups.transfers.push(q);
      else if (
        automatic &&
        q.kind === "verify" &&
        !issue(q) &&
        !q.duplicate &&
        q.details.known &&
        !q.details.conflict &&
        q.details.proof === "kupid" &&
        q.files?.length === 1
      )
        groups.auto.push(q);
      else groups.review.push(q);
    }
    groups.review.sort(
      (a, b) =>
        Number(transferState(b) === "disputed") -
        Number(transferState(a) === "disputed"),
    );
    return groups;
  });
  watch(
    () => lists.value.auto.length,
    (n) => {
      if (!n && tab.value === "auto") tab.value = "review";
    },
  );
  const queue = computed(() =>
    lists.value[tab.value].filter(
      (q: ReviewItem) =>
        filter.value === "전체" ||
        (filter.value === "직접 검토" && !!issue(q)) ||
        (filter.value === "신고"
          ? q.kind === "report" || transferState(q) === "disputed"
          : queueLabel(q) === filter.value),
    ),
  );

  return {
    tab,
    filter,
    issues,
    issue,
    lists,
    queue,
    elapsed,
    server,
    offline,
    limitReached,
  };
}
