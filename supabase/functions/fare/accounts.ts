// 후원자 열람용 계좌와 신고 확인용 계좌는 동의 버전과 열람 경로가 다르다.
import { type Body } from "./database.ts";
import { field } from "./requestInput.ts";
import { protect } from "./runtime.ts";

// 계좌 정보를 저장하기 전에 암호화한다.
export async function encryptPayout(a: Body) {
  if (typeof a?.number !== "string" || !/^\d{6,20}$/.test(a.number))
    throw Error("422");
  return await protect([field(a.bank), a.number, field(a.holder)].join(" · "));
}

// 지원하는 계좌 보관 동의 버전인지 검사한다.
function checkedDisputeVersion(value: unknown) {
  if (value !== "dispute-account-v1" && value !== "dispute-account-v2")
    throw Error("422");
  return value;
}

// 신청서의 계좌와 예금주 정보를 검사하고 저장에 필요한 필드를 구성한다.
export async function payoutFields(input: Body) {
  const disputeVersion = "dispute-account-v2";
  if (input.disputeConsent !== disputeVersion) throw Error("422");
  const cipher = await encryptPayout(input.account);
  const { bank, number } = input.account;
  const disputeCipher = await protect(
    JSON.stringify({
      bank: field(bank),
      number,
      holder: field(input.account.holder),
    }),
    false,
    disputeVersion + ":" + input.key.toLowerCase(),
  );
  return { cipher, disputeConsent: disputeVersion, disputeCipher };
}

// 신고 대상과 열람 조건을 확인한 뒤 해당 계좌만 반환한다.
export async function readDisputeAccount(out: Body) {
  if (!out?.cipher || !out.consentKey) throw Error("409");
  const disputeVersion = checkedDisputeVersion(
    out.version ?? "dispute-account-v1",
  );
  const { bank, number, holder } = JSON.parse(
    await protect(out.cipher, true, disputeVersion + ":" + out.consentKey),
  );
  if (typeof number !== "string" || !/^\d{6,20}$/.test(number))
    throw Error("409");
  return {
    bank: field(bank),
    number,
    ...(disputeVersion === "dispute-account-v2"
      ? { holder: field(holder) }
      : {}),
  };
}
