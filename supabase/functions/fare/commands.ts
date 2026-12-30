// 회원 작업별로 허용할 필드를 구성한다. 입력 객체 전체를 DB에 전달하지 않는다.
import { type Body } from "./database.ts";
import { field, taxiFields } from "./requestInput.ts";
import { payoutFields } from "./accounts.ts";
import { mac } from "./runtime.ts";
import { isStudentEmail } from "../../../src/account/studentEmail.ts";

// 공개 경로와 작업자 전용 요청은 별도 처리되므로 이 목록에 포함하지 않는다.
export const memberOperations: ReadonlySet<string> = new Set([
  "me",
  "offers",
  "carpools",
  "carpoolCreate",
  "carpoolClose",
  "carpoolDelete",
  "join",
  "read",
  "verify",
  "report",
  "resolveReport",
  "proof",
  "request",
  "taxiRequest",
  "taxiPreview",
  "storyPost",
  "storyDelete",
  "approveQuota",
  "pause",
  "scanSwitch",
  "review",
  "file",
  "retry",
  "reserve",
  "enableFunding",
  "sponsorPost",
  "withdrawSponsor",
  "consent",
  "cancel",
  "reveal",
  "disputeAccount",
  "requestAccountFix",
  "changeAccount",
  "sent",
  "thank",
  "receive",
  "dispute",
  "unpaid",
]);

// 계좌 확인과 메시지 등록에서 같은 예약 식별자 형식을 사용한다.
export function validReservationId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
  );
}

// 공통 필드와 분할 후원 금액을 검사한 뒤 역할에 제한된 작업을 선별한다.
export function commandBody(
  op: string,
  input: Body,
  admin: boolean,
  email: string,
) {
  const {
    key,
    id,
    rid,
    ref,
    kind,
    created,
    reason,
    approve,
    both,
    role,
    intake,
    booking,
    sharing,
    obj,
  } = input;
  const b: Body = {
    key,
    id,
    rid,
    ref,
    kind,
    created,
    reason,
    approve,
    both,
    role,
    intake,
    booking,
    sharing,
    obj,
  };
  if (op === "enableFunding") {
    b.accountVersion = input.accountVersion;
    b.fundingConsent = input.fundingConsent;
  }
  if (op === "request" && input.fundingConsent === "multiple-v1")
    b.fundingConsent = input.fundingConsent;
  if (op === "reserve" && ("portion" in input || "remaining" in input)) {
    if (
      !Number.isSafeInteger(input.portion) ||
      !Number.isSafeInteger(input.remaining) ||
      input.portion < 1 ||
      input.portion > input.remaining
    )
      throw Error("422");
    b.portion = input.portion;
    b.remaining = input.remaining;
  }
  if (
    op === "join" &&
    role !== "alumni" &&
    (role !== "student" || !isStudentEmail(email))
  )
    throw Error("403");
  if (["retry", "file", "pause", "unpaid", "review"].includes(op) && !admin)
    throw Error("403");
  return b;
}

// 계좌 변경은 버전과 동의를 확인한다. 수정 요청은 미송금 확인이 있어야 한다.
export async function applyTransferFields(
  op: string,
  input: Body,
  b: Body,
  admin: boolean,
) {
  const { id, rid, reason } = b;
  if (op === "changeAccount" || op === "requestAccountFix") {
    if (
      !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(input.accountVersion) ||
      (rid != null && !validReservationId(rid))
    )
      throw Error("422");
    b.accountVersion = input.accountVersion;
    if (op === "changeAccount") {
      if (input.accountConsent !== "matched-account-v1") throw Error("422");
      b.accountConsent = input.accountConsent;
      Object.assign(b, await payoutFields(input));
    } else {
      if (
        !rid ||
        input.unpaid !== true ||
        !["bank", "number", "holder", "missing"].includes(reason)
      )
        throw Error("422");
      b.unpaid = true;
    }
  }
  if (op === "sent" && typeof input.revealKey === "string")
    b.revealKey = input.revealKey;
  if (op === "report") {
    b.category = field(input.category, 16);
    b.detail = input.detail ? field(input.detail, 70) : "";
  }
  if (op === "resolveReport") {
    if (!admin) throw Error("403");
    b.reportId = field(input.reportId, 36);
    b.resolution = field(input.resolution, 10);
  }
}

// 후원자의 공개 정보와 신청자의 동의는 각각의 버전이 맞을 때만 전달한다.
export function applyPublication(
  op: string,
  input: Body,
  b: Body,
  isRequest: boolean,
) {
  const { id, rid } = b;
  if (op === "thank" || op === "sponsorPost" || op === "withdrawSponsor") {
    if (!Number.isSafeInteger(id) || !validReservationId(rid))
      throw Error("422");
    if (op === "thank") {
      b.message = input.message === "" ? "" : field(input.message, 120);
    } else if (op === "sponsorPost" && input.publication === "sponsor-v1") {
      if (typeof input.cohort !== "string" || !/^[0-9]{2}$/.test(input.cohort))
        throw Error("422");
      b.publication = input.publication;
      b.department = field(input.department, 50);
      b.cohort = input.cohort;
      if (input.name) b.name = field(input.name);
    } else if (
      input.publication ||
      input.department ||
      input.cohort ||
      input.name
    ) {
      throw Error("422");
    }
  }
  if (isRequest || op === "reserve" || op === "sponsorPost") {
    if (input.message) b.message = field(input.message, 120);
  }
  if (isRequest) {
    if (
      input.accountConsent !== "matched-account-v1" ||
      input.publication !== "direct-v2" ||
      typeof input.cohort !== "string" ||
      !/^\d{2}$/.test(input.cohort)
    )
      throw Error("422");
    if (op === "taxiRequest") Object.assign(b, taxiFields(input));
    b.accountConsent = input.accountConsent;
    b.publication = input.publication;
    b.department = field(input.department, 50);
    b.cohort = input.cohort;
    if (input.termsAccepted !== true || input.termsVersion !== "refund-v1") {
      throw Error("422");
    }
    b.termsAccepted = true;
    b.termsVersion = input.termsVersion;
  }
}

// 직접 승인 시 학번 원문은 전송하지 않고 기존 신청과 비교할 값만 만든다.
export async function applyReview(input: Body, b: Body) {
  const { kind, approve } = b;
  if (kind !== "verify") throw Error("403");
  if (approve === true) {
    if (input.numberAbsent) throw Error("422");
    if (input.checkNumber !== undefined) {
      if (
        typeof input.checkNumber !== "string" ||
        !/^(19|20)\d{8}$/.test(input.checkNumber)
      )
        throw Error("422");
      b.check_member = await mac("event1:" + input.checkNumber);
    }
    if (input.kupidReviewed === true) b.kupid_reviewed = true;
  }
}
