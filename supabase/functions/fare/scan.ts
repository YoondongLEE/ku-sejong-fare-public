// 판독 서비스 전용 엔드포인트. 인증과 작업 임대 상태를 확인하고 서버에서 결과를 결정한다.
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.3";
import { env, mac } from "./runtime.ts";
import { type Body, rpc } from "./database.ts";
import { read } from "./requestInput.ts";
import { r2Client, objectUrl } from "./evidence.ts";
import {
  screen,
  visionCandidates,
  visionDecision,
} from "../../../src/screen.ts";

const scanKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
// 판독 작업을 요청할 수 있는 서비스 계정을 확인한다.
export function scanOwner() {
  const owners = env("ADMIN_UIDS").split(",");
  const uid = Deno.env.get("R2_OWNER_UID") || owners[0];
  if (!uid || !owners.includes(uid)) throw Error("403");
  return uid;
}

// 판독 작업의 상태 변경을 전용 DB 함수에 전달한다.
export function scanRPC(action: string, payload: Body = {}) {
  return rpc(scanOwner(), null, "worker", { action, payload }, true);
}

// 추가 판독의 동의와 사용량을 별도 작업으로 처리한다.
async function visionRPC(action: string, payload: Body = {}): Promise<Body> {
  return rpc(scanOwner(), null, "vision", { action, payload }, true).catch(
    () => ({}),
  );
}

// 호출 주체와 작업 상태를 확인한 뒤 판독 결과를 서버 규칙으로 평가한다.
export async function runScan(req: Request) {
  const bearer = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!bearer) throw Error("401");
  const token = await jwtVerify(bearer, scanKeys, {
    algorithms: ["RS256"],
    issuer: "https://accounts.google.com",
    audience: env("SUPABASE_URL") + "/functions/v1/fare/scan",
    requiredClaims: ["exp", "iat", "sub", "email"],
  }).catch(() => {
    throw Error("401");
  });
  if (
    token.payload.sub !== env("SCAN_SERVICE_SUB") ||
    token.payload.email !== env("SCAN_SERVICE_EMAIL") ||
    token.payload.email_verified !== true
  )
    throw Error("403");
  const input = await read(req);
  if (input.probeResult) {
    await visionRPC("probeResult", {
      result: input.probeResult,
      token: input.token,
    });
    return {};
  }
  if (input.probe === true && !input.lease) {
    const probe = await visionRPC("probe");
    if (probe.token) return { probeToken: probe.token };
  }
  if (input.preview === true && !input.lease) return {};
  if (input.lease) {
    const lease = input.lease;
    const task = await scanRPC("context", { lease });
    if (task.obj) {
      const scans = input.scans;
      if (
        input.failed ||
        !Array.isArray(scans) ||
        scans.length !== task.ids.length ||
        scans.some(
          (s) =>
            typeof s?.text !== "string" ||
            s.text.length > 12000 ||
            !Number.isFinite(s.confidence) ||
            s.confidence > 100,
        )
      ) {
        if (input.preview === true) return {};
        await scanRPC("finish", { lease, failed: true });
      } else {
        const now = Date.now();
        let result = screen(task, scans, now);
        if (input.preview === true || input.secondary) {
          const indexes = visionCandidates(task, scans, result, now);
          const files = indexes.map((i) => task.ids[i]);
          if (input.preview === true) {
            return indexes.length &&
              (await visionRPC("reserve", { lease, files })).ok === true
              ? { indexes }
              : {};
          }
          if (
            indexes.length &&
            (await visionRPC("validate", { lease, files })).ok === true
          ) {
            result = visionDecision(
              task,
              scans,
              result,
              indexes,
              input.secondary,
              now,
            );
          }
        }
        let reason = result.issue;
        if (
          task.details?.role === "student" &&
          reason.includes("성명 불일치")
        ) {
          const eligible =
            visionCandidates(task, scans, result, now).length > 0;
          reason += !eligible
            ? " · 추가 판독 제외"
            : input.secondary
              ? " · 추가 판독 미충족"
              : " · 추가 판독 결과 없음";
        }
        await scanRPC("finish", {
          lease,
          issue: reason,
          matched: !result.issue,
          kupid: task.kind === "verify" && task.details?.proof === "kupid",
          check_member: result.checkNumber
            ? await mac("event1:" + result.checkNumber)
            : undefined,
        });
      }
    }
  }
  if (input.preview === true || input.stop === true) return {};
  for (let i = 0; i < 5; i++) {
    const job = await scanRPC("take");
    if (job.skip) continue;
    if (!job.lease) return {};
    const client = r2Client();
    const urls = await Promise.all(
      job.files.map(async (obj: string) => {
        const signed = await client.sign(objectUrl(obj) + "?X-Amz-Expires=90", {
          method: "GET",
          aws: { signQuery: true },
        });
        return signed.url;
      }),
    );
    const context = await scanRPC("context", { lease: job.lease });
    return {
      lease: job.lease,
      urls,
      visionV1: true,
      certificate: context.kind === "verify",
    };
  }
  return {};
}
