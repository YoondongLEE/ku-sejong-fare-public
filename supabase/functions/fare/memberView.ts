// 일반 회원과 운영자가 같은 경로를 쓰므로 조회 옵션과 응답을 모두 제한한다.
import { type Body, system } from "./database.ts";
import { redactQueue, attachDisputeEmails } from "./adminReview.ts";
import { scanRPC } from "./scan.ts";
import { reportAuthUsers } from "./retention.ts";

// 만료된 예약을 먼저 정리해야 후원 목록과 내 요청의 잔액이 일치한다.
export async function readMemberView(
  op: string,
  req: Request,
  admin: boolean,
  who: string,
  call: (action: string, body: Body) => Promise<Body>,
) {
  await system("expire");
  const request = new URL(req.url).searchParams.get("request");
  const data = await call(
    op,
    op === "offers" &&
      request &&
      /^[1-9]\d{0,9}$/.test(request) &&
      Number(request) <= 2147483647
      ? { id: Number(request) }
      : op === "me" && admin
        ? { disputeContacts: true, reportApplicants: true }
        : {},
  );
  if (op === "me") {
    data.fundingEdge = 1;
    data.storiesEdge = 1;
    data.certificateUploadVersion = 2;
    data.certificateReviewVersion = 4;
  }
  // 운영자 추가 인증과 DB 역할을 함께 확인한다.
  const contacts = attachDisputeEmails(data, op === "me" && admin);
  if (op === "me" && admin && data.role === "admin") {
    data.cleanerConfigured = Boolean(Deno.env.get("FARE_AUTH_CLEANER"));
    [data.serverOCR, data.authUsers] = await Promise.all([
      scanRPC("status").catch(() => ({ unavailable: true })),
      reportAuthUsers(
        { frozenAt: data.frozenAt, authUsers: data.authUsers },
        who,
      ),
    ]);
  }
  await contacts;
  return { ...redactQueue(data), serverTime: Date.now() };
}
