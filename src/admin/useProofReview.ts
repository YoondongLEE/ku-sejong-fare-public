// 증빙 열람과 직접 심사를 연결한다. 승인에 필요한 열람 기록은 현재 화면 안에서만 유지한다.
import { useSensitivePreview } from "../shared/useSensitivePreview";
import type { ReviewItem } from "./types";
import { isStudentReview as isStudent } from "./useReviewQueue";
import { ref, watch } from "vue";
import { isExpenseKind } from "../requests/travel";
import { demo, api } from "../api";
import type { AdminState, useReviewQueue } from "./useReviewQueue";

// 대기열의 현재 상태를 참조하므로 조회가 바뀌어도 이미 닫은 증빙은 다시 열리지 않는다.
export function useProofReview(
  props: AdminState,
  reviewQueue: ReturnType<typeof useReviewQueue>,
  emit: (event: "send" | "refresh", ...args: unknown[]) => void,
) {
  const { queue, tab, filter, issue } = reviewQueue;
  // 현재 미리보기와 이미 열람한 파일 목록을 구분해 열람 조건을 판단한다.
  const selectedFile = ref("");
  const viewed = ref(new Set<string>());
  const reviewedFiles = (q: ReviewItem) =>
    q.files?.length && q.files.every((obj: string) => viewed.value.has(obj));
  const photo = ref(""),
    error = ref("");
  watch(tab, () => {
    filter.value = "전체";
    closeProof();
  });

  // 증빙 슬롯을 기준으로 현장 사진과 항목별 영수증을 구별한다.
  function proofLabel(q: ReviewItem, obj: string, index: number) {
    const slot = q.applicant?.proofSlots?.[obj];
    if (slot === 0) return "현장 사진";
    const leg = q.details?.legs?.[(slot ?? 0) - 1];
    if (leg && isExpenseKind(leg.method)) return leg.method + " 영수증";
    if (!leg) return "증빙 " + (index + 1);
    return (
      "교통편 " +
      slot +
      " · " +
      (leg.method === "자차" ? "주행 이력" : "영수증")
    );
  }
  const needsNewProof = (q: ReviewItem) => q.details.proof !== "kupid";
  const excluded = (q: ReviewItem) =>
    /^(대학원 과정|주민등록번호 항목)/.test(issue(q) || "");

  // 원본 열람, 검토 버전, 학번 충돌 여부를 모두 확인한 뒤 직접 승인을 허용한다.
  function canApprove(q: ReviewItem) {
    if (q.kind !== "verify") return false;
    if (!reviewedFiles(q)) return false;
    if (!isStudent(q)) return false;
    return (
      (demo || props.m.certificateReviewVersion === 4) &&
      q.files?.length === 1 &&
      !needsNewProof(q) &&
      !excluded(q) &&
      q.details.known &&
      !q.details.conflict &&
      (!q.duplicate || demo || props.m.manualDuplicateVersion === 1)
    );
  }

  // 동일 이미지의 예외 승인은 추가 확인을 받고 기록용 사유를 별도로 전송한다.
  function review(q: ReviewItem, approve: boolean) {
    if (approve && !canApprove(q)) return;
    if (q.kind !== "verify") return;
    const kupidApproval = approve && isStudent(q);
    const duplicate = kupidApproval && q.duplicate;
    if (
      duplicate &&
      !confirm(
        `#${q.ref.slice(0, 6)} · ${q.details.name} 님의 증빙은 이전에 제출된 이미지와 같습니다.\n원본의 이름·학번·학과·학적 상태가 신청 정보와 일치하고 중복 지원이 아님을 확인하셨나요? 직접 승인하면 운영자 기록에 남습니다.`,
      )
    )
      return;
    const reason = approve
      ? duplicate
        ? "MANUAL_DUPLICATE_V1"
        : ""
      : prompt("보완 사유 (개인정보 제외)");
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
      ...(kupidApproval ? { kupidReviewed: true, obj: q.files?.[0] } : {}),
    });
  }
  const numberNote = ref("");
  let inspection = 0;

  // 이전에 선택한 증빙이 다음 항목에 보이지 않도록 미리보기를 지운다.
  function closeProof() {
    inspection++;
    selectedFile.value = photo.value = error.value = numberNote.value = "";
  }
  useSensitivePreview(closeProof);
  watch(queue, () => {
    if (
      selectedFile.value &&
      !queue.value.some((q: ReviewItem) =>
        q.files?.includes(selectedFile.value),
      )
    )
      closeProof();
  });

  // 응답을 기다리는 동안 선택한 증빙이 바뀌었는지 확인한다.
  async function inspect(q: ReviewItem, obj: string) {
    closeProof();
    const current = inspection;
    const showSubmittedNumber =
      isStudent(q) && !needsNewProof(q) && q.details.known;
    try {
      const result = await api("file", { obj, showSubmittedNumber });
      if (
        inspection !== current ||
        document.hidden ||
        !queue.value.some((row) => row.files?.includes(obj))
      )
        return;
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

  return {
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
  };
}
