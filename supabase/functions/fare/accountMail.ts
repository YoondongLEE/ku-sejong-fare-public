// 계좌 수정 안내를 보내기 직전에 수신자와 대기 상태를 다시 확인한다.
import { type Body, system } from "./database.ts";
import { enc, mac } from "./runtime.ts";
import { read } from "./requestInput.ts";
import { accountRecipient } from "./retention.ts";

// Only the private mailer can pull a notice. No caller can supply the recipient.

// 발송 작업의 인증을 확인하고 서버가 지정한 수신자만 사용한다.
export async function serveAccountMail(
  req: Request,
  queue = (b: Body) => system("accountMail", b),
  lookup = accountRecipient,
) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(
    req.headers.get("authorization") || "",
  )?.[1];
  if (!token) throw Error("403");
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(token)),
  );
  const verifier = Array.from(digest, (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (verifier !== Deno.env.get("FARE_MAIL_HASH")) throw Error("403");
  const input = await read(req, 256);
  if (
    input?.action === "ack" &&
    typeof input.job === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.job)
  ) {
    await queue({ action: "ack", job: input.job });
    return { ok: true };
  }
  if (input?.action !== "claim" || Object.keys(input).length !== 1)
    throw Error("422");
  const item = await queue({ action: "claim", job: null });
  if (item.stop) return { stop: true };
  if (!item.delivery) return {};
  const email = await lookup(item.uid);
  if (!email || (await mac("email:" + email)) !== item.key) throw Error("503");
  const live = await queue({ action: "check", job: item.delivery });
  return live.delivery === item.delivery
    ? { job: item.delivery, to: email }
    : {};
}
