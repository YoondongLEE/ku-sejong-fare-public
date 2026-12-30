// 공통 요청 검사와 권한 확인을 거친 뒤 작업별 처리기로 전달한다.
import { identify } from "./identity.ts";
import { readMemberView } from "./memberView.ts";
import { stageEvidence } from "./stageEvidence.ts";
import { env, bytes, base64, mac, protect } from "./runtime.ts";
import { type Body, rpc, system } from "./database.ts";
import { read, field, taxiCode } from "./requestInput.ts";
import { storage, clean } from "./evidence.ts";
import { submittedNumber } from "./adminReview.ts";
import { readDisputeAccount } from "./accounts.ts";
import { serveAccountMail } from "./accountMail.ts";
import { sweepStories, showStory, changeStory } from "./stories.ts";
import { scanOwner, scanRPC, runScan } from "./scan.ts";
import { cleanAuth } from "./retention.ts";
import { publicSummary, invalidateSummary } from "./publicSummary.ts";
import {
  memberOperations,
  validReservationId,
  commandBody,
  applyTransferFields,
  applyPublication,
  applyReview,
} from "./commands.ts";

// 기존 호출자와 검증 도구가 사용하는 공개 함수 이름을 유지한다.
export { protect } from "./runtime.ts";
export { decode } from "./evidence.ts";
export { requestLeg, taxiFields } from "./requestInput.ts";
export { encryptPayout, payoutFields, readDisputeAccount } from "./accounts.ts";
export {
  redactQueue,
  attachDisputeEmails,
  submittedNumber,
} from "./adminReview.ts";
export { serveAccountMail } from "./accountMail.ts";
export { changeStory } from "./stories.ts";

// 요청 출처와 작업 권한을 확인하고 허용한 작업에 한해 처리 결과를 반환한다.
export async function handle(req: Request) {
  let phase = "init";
  const origin = Deno.env.get("SITE_ORIGIN") || "";
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization,content-type,x-admin",
    "Access-Control-Allow-Methods": "POST,GET,OPTIONS",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  const reply = (data: unknown, status = 200) =>
    Response.json(data, { status, headers });
  try {
    if (req.method === "OPTIONS") return reply({});
    const op = new URL(req.url).pathname.split("/").pop()!;
    for (const k of [
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
      "R2_BUCKET",
      "R2_ACCOUNT_ID",
      "FIREBASE_PROJECT_ID",
      "ADMIN_UIDS",
    ])
      env(k);
    if (
      !origin.startsWith("https://") ||
      env("LIVE_ENABLED") !== "yes" ||
      env("ACCOUNT_KEY") === env("HMAC_KEY") ||
      [
        env("ACCOUNT_KEY"),
        env("HMAC_KEY"),
        env("ADMIN_FACTOR"),
        env("CLEANUP_TOKEN"),
      ].some((k) => bytes(k).length !== 32)
    )
      throw Error("503");
    if (
      op === "cleanup" &&
      req.method === "POST" &&
      req.headers.get("authorization") === "Bearer " + env("CLEANUP_TOKEN")
    ) {
      await system("expire");
      await clean();
      phase = "authCleanup";
      await cleanAuth(system);
      await sweepStories().catch(() => {});
      return reply({});
    }
    if (op === "accountMail" && req.method === "POST") {
      phase = "accountMail";
      return reply(await serveAccountMail(req));
    }
    if (op === "scan" && req.method === "POST")
      return reply(await runScan(req));
    if (op === "storyPhoto" && req.method === "GET")
      return await showStory(req);
    if (req.headers.get("origin") !== origin) throw Error("403");
    if (["taxiPreview", "taxiRequest"].includes(op)) throw Error("409");
    if (op === "stories" && req.method === "GET") {
      const author = req.headers.has("authorization")
        ? await mac("story:" + (await identify(req)).who)
        : undefined;
      return reply(await rpc(null, null, "stories", { author }));
    }
    if (op === "summary" && req.method === "GET") {
      return reply(await publicSummary());
    }
    if (!memberOperations.has(op)) throw Error("403");
    // 아래 작업은 이메일 인증을 마친 사용자만 요청할 수 있다.
    const { who, email, mail } = await identify(req);
    const listed = env("ADMIN_UIDS").split(",").includes(who);
    const factor = req.headers.get("x-admin");
    if (listed && op === "me" && req.method === "GET" && !factor)
      return reply({ error: "ADMIN_FACTOR_REQUIRED" }, 403);
    const admin = listed && factor === env("ADMIN_FACTOR");
    // 운영자 권한은 클라이언트 입력과 분리하고 검증한 세션에서만 전달한다.
    const call = (action: string, body: Body) =>
      rpc(
        who,
        mail,
        action,
        { ...body, ownerUid: admin ? Deno.env.get("R2_OWNER_UID") : undefined },
        admin,
      );
    if (op === "carpools" && req.method === "GET")
      return reply(await call(op, {}));
    if (["me", "offers"].includes(op) && req.method === "GET") {
      return reply(await readMemberView(op, req, admin, who, call));
    }
    if (
      req.method !== "POST" ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      throw Error("422");
    phase = "body";
    const input = await read(req);
    if (
      !input ||
      typeof input.key !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(input.key)
    )
      throw Error("422");
    if (op === "storyPost" || op === "storyDelete")
      return reply(
        await changeStory(op, input, await mac("story:" + who), call),
      );
    if (op === "taxiPreview")
      return reply(
        await call(op, { key: input.key, taxiCode: taxiCode(input.taxiCode) }),
      );
    const isRequest = op === "request" || op === "taxiRequest";
    if (
      op === "request" &&
      ["taxiMode", "taxiCode", "taxiConsent", "share"].some((k) => k in input)
    )
      throw Error("422");
    if (op === "carpools") throw Error("422");
    if (op === "carpoolCreate") {
      return reply(
        await call(op, {
          key: input.key,
          kind: field(input.kind, 6),
          origin: field(input.origin, 40),
          destination: field(input.destination, 40),
          seats: input.seats,
          departure: field(input.departure, 16),
          note: input.note ? field(input.note, 120) : "",
          chat: field(input.chat, 110),
        }),
      );
    }
    if (op === "carpoolClose" || op === "carpoolDelete") {
      if (!Number.isSafeInteger(input.id)) throw Error("422");
      return reply(
        await call(op, { key: input.key, id: input.id, closed: input.closed }),
      );
    }
    if (op === "scanSwitch") {
      if (!admin || who !== scanOwner() || typeof input.enabled !== "boolean")
        throw Error("403");
      // Require the live DB admin role and matching email in addition to the allowlist and factor.
      if ((await call("me", {})).role !== "admin") throw Error("403");
      return reply(await scanRPC("switch", { enabled: input.enabled }));
    }
    if (op === "approveQuota") {
      if (!admin || who !== Deno.env.get("R2_OWNER_UID")) throw Error("403");
      return reply(
        await call(op, {
          key: input.key,
          lockId: input.lockId,
          ceiling: input.ceiling,
        }),
      );
    }
    const b = commandBody(op, input, admin, email);
    const { key, id, rid, obj } = b;
    if (op === "disputeAccount") {
      if (!admin) throw Error("403");
      if (
        !Number.isSafeInteger(id) ||
        id < 1 ||
        id > 2147483647 ||
        !validReservationId(rid)
      )
        throw Error("422");
      return reply(await readDisputeAccount(await call(op, { key, id, rid })));
    }
    await applyTransferFields(op, input, b, admin);
    if (op === "proof") {
      if (!Number.isInteger(input.slot) || input.slot < 0 || input.slot > 3)
        throw Error("422");
      const allowed = await call("proof", { key, id, slot: input.slot });
      if (typeof allowed !== "string") throw Error("409");
      const file = await storage(allowed, "GET");
      return reply({
        image:
          "data:image/jpeg;base64," +
          base64(new Uint8Array(await file.arrayBuffer())),
      });
    }
    applyPublication(op, input, b, isRequest);
    if (op === "review") await applyReview(input, b);
    if (op === "retry") {
      await system("retry");
      await clean();
      return reply({});
    }
    if (op === "file") {
      const allowed = await call("file", { obj, key });
      if (typeof allowed !== "string" || allowed !== obj) throw Error("503");
      const file = await storage(allowed, "GET");
      let number;
      let numberUnavailable = false;
      if (admin && input.showSubmittedNumber === true) {
        try {
          number = await submittedNumber(await call("me", {}), allowed);
        } catch {
          numberUnavailable = true;
        }
      }
      return reply({
        submittedNumber: number,
        numberUnavailable: numberUnavailable || undefined,
        image:
          "data:image/jpeg;base64," +
          base64(new Uint8Array(await file.arrayBuffer())),
      });
    }
    if (op === "verify" || isRequest) {
      await stageEvidence({
        op,
        input,
        body: b,
        who,
        email,
        call,
        setPhase(step) {
          phase = step;
        },
      });
    }
    if (op === "reserve") await system("expire");
    // 증빙 업로드까지 성공한 요청만 업무 처리 함수로 넘긴다.
    phase = "commit";
    const out = await call(op, b);
    if (op === "reveal" && out.cipher)
      return reply({
        account: await protect(out.cipher, true),
        accountVersion: out.accountVersion,
        revealKey: out.revealKey,
      });
    invalidateSummary(op);
    if (["review", "sent", "receive", "resolveReport"].includes(op))
      await clean().catch(() => {});
    return reply(out);
  } catch (e) {
    if (e instanceof Error && e.message === "R2_LOCKED")
      return reply({ error: "R2_LOCKED" }, 429);
    const status =
      e instanceof Error && /^(401|403|409|422|429)$/.test(e.message)
        ? Number(e.message)
        : 503;
    if (status === 503) console.error("fare.failure", phase);
    return reply({ error: status }, status);
  }
}
