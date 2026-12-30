// 공개 홈에 필요한 통계와 지원 기능 버전만 캐시한다. 회원별 응답은 여기에 넣지 않는다.
import { type Body, rpc } from "./database.ts";
let cache: { until: number; value: Body } | undefined;

// 접수 시작 시각을 넘겨 이전 안내가 남지 않도록 캐시의 수명을 제한한다.
export async function publicSummary() {
  const now = Date.now();
  if (!cache || cache.value.publicLists || cache.until <= now) {
    const value = await rpc(null, null, "summary", {});
    const start = Date.parse(value.starts);
    const until =
      value.registration && Number.isFinite(start)
        ? Math.min(now + 15000, start)
        : now + 15000;
    cache = { until, value };
  }
  return {
    ...cache.value,
    serverTime: Date.now(),
    certificateReviewVersion: 4,
    certificateUploadVersion: 2,
    receiptVersion: 2,
    accountCorrectionEdge: 1,
    accountMailEdge: 1,
    disputeContactsEdge: 1,
    disputeAccountEdge: 1,
    disputeConsentRequired: true,
    reportApplicantEdge: 1,
    fundingEdge: 1,
    storiesEdge: 1,
    directMatchingVersion: 2,
    refundVersion: 1,
  };
}

// 신청·후원·신고가 확정된 뒤에만 홈페이지 목록과 통계를 다시 읽게 한다.
export function invalidateSummary(op: string) {
  if (
    [
      "request",
      "taxiRequest",
      "reserve",
      "enableFunding",
      "sponsorPost",
      "withdrawSponsor",
      "cancel",
      "sent",
      "thank",
      "dispute",
      "unpaid",
      "receive",
      "report",
      "resolveReport",
    ].includes(op)
  )
    cache = undefined;
}
