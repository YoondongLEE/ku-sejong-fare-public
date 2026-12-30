// 작업별 RPC와 서버 전용 호출을 한곳에서 관리한다. 클라이언트에 원본 DB 오류를 노출하지 않는다.
import { env } from "./runtime.ts";

export type Body = Record<string, any>;

// 작업 종류에 맞는 DB 함수를 선택하고 서버 자격 정보로 요청한다.
export async function rpc(
  who: string | null,
  mail: string | null,
  op: string,
  b: Body,
  extra = false,
) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const mailJob = op === "accountMail" && who === null && extra;
  const worker = op === "worker" || op === "vision";
  const r = await fetch(
    env("SUPABASE_URL") +
      "/rest/v1/rpc/" +
      (mailJob
        ? "fare_account_mail"
        : op === "vision"
          ? "fare_vision"
          : worker
            ? "fare_ocr"
            : op === "stories" || op.startsWith("story")
              ? "fare_stories"
              : "fare_guard"),
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: key,
        authorization: "Bearer " + key,
      },
      body: JSON.stringify(
        mailJob
          ? b
          : worker
            ? { actor_uid: who, action_name: b.action, payload: b.payload }
            : { who, mail, op, b, extra },
      ),
    },
  );
  if (!r.ok) {
    const err = await r.json();
    if (op === "batch" && !["403", "409", "422", "429"].includes(err.message))
      console.error(
        "fare.batch",
        r.status,
        /^[A-Z0-9]{5,9}$/.test(err.code || "") ? err.code : "other",
      );
    throw Error(
      ["403", "409", "422", "429"].includes(err.message)
        ? err.message
        : err.code === "23505"
          ? "409"
          : err.code?.startsWith("22")
            ? "422"
            : "503",
    );
  }
  const result = await r.json();
  if (result?.blocked === true) throw Error("R2_LOCKED");
  return result;
}

export const system = (op: string, b = {}) => rpc(null, null, op, b, true);
