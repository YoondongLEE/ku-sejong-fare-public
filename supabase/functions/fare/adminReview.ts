// 운영자 검토에 필요한 정보만 제공한다. 대기 목록과 원본 열람의 공개 범위가 다르다.
import { type Body } from "./database.ts";
import { mac, protect } from "./runtime.ts";
import { verifiedContacts } from "./retention.ts";

// 학번은 운영자가 해당 증빙을 열 때에만 대조한다. 대기 목록에는 암호문도 남기지 않는다.
// 신고 연락처 조회용 참조값 역시 서버 안에서만 쓴다. 계좌 열람은 별도 권한과 감사를 거친다.
export function redactQueue(data: Body) {
  for (const row of data.queue ?? []) {
    if (row.details) delete row.details.numberCipher;
    if (row.details?.dispute) delete row.details.dispute.contactRef;
    if (row.details?.dispute?.applicant)
      delete row.details.dispute.applicant.contactRef;
  }
  for (const report of data.reports ?? []) {
    if (report.applicant) delete report.applicant.contactRef;
  }
  return data;
}

// Only the authenticated administrator's unresolved reports qualify.
// A Firebase outage must not hide the incident or prevent its resolution.

// 운영자 조회가 허용된 신고에만 확인된 연락처를 연결한다.
export async function attachDisputeEmails(
  data: Body,
  admin: boolean,
  lookup = verifiedContacts,
) {
  const pending: { target: Body; uid: string; key: string }[] = [];

  // 조회할 대상을 모아 연락처 결과가 해당 항목에 돌아가게 한다.
  function enqueue(target?: Body) {
    if (!target) return;
    const ref = target.contactRef;
    delete target.contactRef;
    target.email = null;
    if (ref?.uid && ref.key)
      pending.push({ target, uid: ref.uid, key: ref.key });
  }
  for (const report of data.reports ?? []) {
    if (
      admin &&
      data.role === "admin" &&
      report.reportId &&
      report.id &&
      report.created
    )
      enqueue(report.applicant);
    else delete report.applicant;
  }
  for (const row of data.queue ?? []) {
    const dispute = row.details?.dispute;
    if (!dispute) continue;
    if (
      !admin ||
      data.role !== "admin" ||
      row.kind !== "request" ||
      row.details.status !== "DISPUTED" ||
      !row.details.rid ||
      !dispute.reportedAt
    ) {
      delete row.details.dispute;
      continue;
    }
    enqueue(dispute);
    enqueue(dispute.applicant);
  }
  if (!pending.length) return;
  const signal = AbortSignal.timeout(5000);
  for (let i = 0; i < pending.length && !signal.aborted; i += 100) {
    const batch = pending.slice(i, i + 100);
    try {
      const emails = await lookup(
        batch.map((item) => item.uid),
        undefined,
        undefined,
        signal,
      );
      for (const item of batch) {
        const email = emails.get(item.uid);
        if (email && (await mac("email:" + email)) === item.key)
          item.target.email = email;
      }
    } catch {
      // Keep the remaining fields and allow retry on refresh.
    }
  }
}

// 심사에 필요한 경우에만 임시 보관된 학번을 복원한다.
export async function submittedNumber(data: Body, obj: string) {
  if (data.role !== "admin" || data.ended) return undefined;
  const row = data.queue?.find(
    (item: Body) =>
      item.kind === "verify" &&
      item.files?.length === 1 &&
      item.files[0] === obj &&
      item.details?.proof === "kupid" &&
      item.details.known === true &&
      item.details.role === "student",
  );
  const cipher = row?.details.numberCipher;
  if (!row || !cipher) return undefined;
  const value = await protect(cipher, true, "kupid:" + obj);
  if (!/^(19|20)\d{8}$/.test(value)) throw Error("422");
  return value;
}
