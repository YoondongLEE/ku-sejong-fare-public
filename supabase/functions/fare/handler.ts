import { certificateJpeg } from "./certificate.ts";
import { cleanAuth, reportAuthUsers } from "./retention.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.3";
import { AwsClient } from "npm:aws4fetch@1.0.20";
import jpeg from "npm:jpeg-js@0.4.4";
import { hints } from "./ocr.ts";
import {
  screen,
  visionCandidates,
  visionDecision,
} from "../../../src/screen.ts";
const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw Error("503");
  return v;
};
const enc = new TextEncoder();
const bytes = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
function base64(buf: Uint8Array) {
  let out = "";
  for (let k = 0; k < buf.length; k += 8192)
    out += String.fromCharCode(...buf.subarray(k, k + 8192));
  return btoa(out);
}
async function mac(text: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(env("HMAC_KEY")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))),
  );
}
export async function protect(value: string, decrypt = false, context = "") {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(env("ACCOUNT_KEY")),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  if (decrypt) {
    const [iv, cipher] = value.split(".");
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes(iv), additionalData: enc.encode(context) },
        key,
        bytes(cipher),
      ),
    );
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return (
    base64(iv) +
    "." +
    base64(
      new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: enc.encode(context) },
          key,
          enc.encode(value),
        ),
      ),
    )
  );
}
// Only the admin's explicit file view may return the input for this exact proof.
// Keep both the number and its ciphertext out of list responses.
export function redactQueue(data: Body) {
  for (const row of data.queue ?? []) {
    if (row.details) delete row.details.numberCipher;
  }
  return data;
}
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
const jwks = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);
async function identify(req: Request) {
  const project = env("FIREBASE_PROJECT_ID");
  try {
    const token =
      req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] || "";
    const { payload } = await jwtVerify(token, jwks, {
      issuer: "https://securetoken.google.com/" + project,
      audience: project,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "auth_time", "sub", "email"],
    });
    const now = Date.now() / 1000;
    if (
      !payload.sub ||
      payload.sub.length > 128 ||
      payload.email_verified !== true ||
      typeof payload.email !== "string" ||
      !payload.iat ||
      payload.iat > now ||
      typeof payload.auth_time !== "number" ||
      payload.auth_time > now
    )
      throw Error();
    const email = payload.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw Error();
    return { who: payload.sub, email, mail: await mac("email:" + email) };
  } catch {
    throw Error("401");
  }
}
type Body = Record<string, any>;
async function rpc(
  who: string | null,
  mail: string | null,
  op: string,
  b: Body,
  extra = false,
) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const worker = op === "worker" || op === "vision";
  const r = await fetch(
    env("SUPABASE_URL") +
      "/rest/v1/rpc/" +
      (op === "vision" ? "fare_vision" : worker ? "fare_ocr" : "fare_guard"),
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: key,
        authorization: "Bearer " + key,
      },
      body: JSON.stringify(
        worker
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
function r2Client() {
  return new AwsClient({
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    region: "auto",
    service: "s3",
    retries: 0,
  });
}
function objectUrl(obj: string) {
  return (
    "https://" +
    env("R2_ACCOUNT_ID") +
    ".r2.cloudflarestorage.com/" +
    env("R2_BUCKET") +
    "/" +
    obj
  );
}
async function storage(obj: string, method: string, data?: Uint8Array) {
  const r = await r2Client().fetch(objectUrl(obj), {
    redirect: "error",
    method,
    ...(data
      ? {
          body: new Uint8Array(data),
          headers: { "content-type": "image/jpeg" },
        }
      : {}),
  });
  if (!r.ok) {
    console.error("fare.storage", method, r.status);
    throw Error("503");
  }
  return r;
}
const system = (op: string, b = {}) => rpc(null, null, op, b, true);
async function clean() {
  const jobs: string[] = await system("clean");
  for (const obj of jobs) {
    let ok = false;
    try {
      await storage(obj, "DELETE");
      ok = true;
    } catch {}
    await system("deleted", { obj, ok });
  }
}
export function decode(file: string, certificate = false) {
  try {
    if (
      typeof file !== "string" ||
      file.length > (certificate ? 1133359 : 920000) ||
      !file.startsWith("data:image/jpeg;base64,")
    )
      throw Error();
    const raw = bytes(file.slice(23));
    if (certificate) {
      const clean = certificateJpeg(raw);
      jpeg.decode(clean, {
        maxResolutionInMP: 6.25,
        maxMemoryUsageInMB: 150,
        formatAsRGBA: false,
        useTArray: true,
        tolerantDecoding: false,
      });
      return clean;
    }
    const img = jpeg.decode(raw, {
      maxResolutionInMP: 2.4,
      maxMemoryUsageInMB: 64,
      useTArray: true,
      tolerantDecoding: false,
    });
    if (
      img.width > 1500 ||
      img.height > 1500 ||
      Math.min(img.width, img.height) < 100
    )
      throw Error();
    const data = jpeg.encode(
      { width: img.width, height: img.height, data: img.data },
      80,
    ).data;
    if (data.length > 850000) throw Error();
    return new Uint8Array(data);
  } catch {
    throw Error("422");
  }
}
function field(s: unknown, max = 30) {
  if (
    typeof s !== "string" ||
    !s.trim() ||
    s.length > max ||
    /[\u0000-\u001f]/.test(s)
  )
    throw Error("422");
  return s.trim();
}
async function read(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw Error("422");
  const decoder = new TextDecoder();
  let size = 0,
    s = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 3750000) {
      await reader.cancel();
      throw Error("422");
    }
    s += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(s + decoder.decode());
  } catch {
    throw Error("422");
  }
}
let cache: { until: number; value: unknown } | undefined;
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
      return reply({});
    }
    if (op === "scan" && req.method === "POST")
      return reply(await runScan(req));
    if (req.headers.get("origin") !== origin) throw Error("403");
    if (op === "summary" && req.method === "GET") {
      if (
        !cache ||
        (cache.value as Body).publicLists ||
        cache.until < Date.now()
      )
        cache = {
          until: Date.now() + 15000,
          value: await rpc(null, null, "summary", {}),
        };
      return reply({
        ...(cache.value as Body),
        certificateReviewVersion: 4,
        certificateUploadVersion: 2,
        receiptVersion: 2,
        directMatchingVersion: 2,
        refundVersion: 1,
      });
    }
    if (
      ![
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
        "approveQuota",
        "pause",
        "scanSwitch",
        "review",
        "file",
        "retry",
        "reserve",
        "sponsorPost",
        "withdrawSponsor",
        "consent",
        "cancel",
        "reveal",
        "sent",
        "thank",
        "receive",
        "dispute",
        "unpaid",
      ].includes(op)
    )
      throw Error("403");
    const { who, email, mail } = await identify(req);
    const listed = env("ADMIN_UIDS").split(",").includes(who);
    const factor = req.headers.get("x-admin");
    if (listed && op === "me" && req.method === "GET" && !factor)
      return reply({ error: "ADMIN_FACTOR_REQUIRED" }, 403);
    const admin = listed && factor === env("ADMIN_FACTOR");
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
      await system("expire");
      const data = await call(op, {});
      if (op === "me") {
        data.certificateUploadVersion = 2;
        data.certificateReviewVersion = 4;
      }
      if (op === "me" && admin && data.role === "admin") {
        data.cleanerConfigured = Boolean(Deno.env.get("FARE_AUTH_CLEANER"));
        [data.serverOCR, data.authUsers] = await Promise.all([
          scanRPC("status").catch(() => ({ unavailable: true })),
          reportAuthUsers(data, who),
        ]);
      }
      return reply(redactQueue(data));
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
    if (
      op === "join" &&
      role !== "alumni" &&
      (role !== "student" || email.split("@")[1] !== "korea.ac.kr")
    )
      throw Error("403");
    if (["retry", "file", "pause", "unpaid", "review"].includes(op) && !admin)
      throw Error("403");
    if (op === "report") {
      b.category = field(input.category, 16);
      b.detail = input.detail ? field(input.detail, 70) : "";
    }
    if (op === "resolveReport") {
      if (!admin) throw Error("403");
      b.reportId = field(input.reportId, 36);
      b.resolution = field(input.resolution, 10);
    }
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
    if (op === "thank" || op === "sponsorPost" || op === "withdrawSponsor") {
      if (
        !Number.isSafeInteger(id) ||
        typeof rid !== "string" ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(rid)
      )
        throw Error("422");
      if (op === "thank") {
        b.message = input.message === "" ? "" : field(input.message, 120);
      } else if (op === "sponsorPost" && input.publication === "sponsor-v1") {
        if (
          typeof input.cohort !== "string" ||
          !/^[0-9]{2}$/.test(input.cohort)
        )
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
    if (op === "request" || op === "reserve" || op === "sponsorPost") {
      if (input.message) b.message = field(input.message, 120);
    }
    if (op === "request") {
      if (
        input.accountConsent !== "matched-account-v1" ||
        input.publication !== "direct-v2" ||
        typeof input.cohort !== "string" ||
        !/^\d{2}$/.test(input.cohort)
      )
        throw Error("422");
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
    if (op === "review" && kind !== "verify") throw Error("403");
    if (op === "review" && kind === "verify" && approve === true) {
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
    if (["verify", "request"].includes(op)) {
      if (
        !Array.isArray(input.files) ||
        input.files.length < 1 ||
        input.files.length > (op === "request" ? 4 : 1)
      )
        throw Error("422");
      if (op === "verify") {
        const profile = await call("me", {});
        if (profile.role !== "student" || email.split("@")[1] !== "korea.ac.kr")
          throw Error("403");
        const d = input.details || {};
        if (
          d.proof !== "kupid" ||
          typeof d.number !== "string" ||
          !/^(19|20)\d{8}$/.test(d.number)
        )
          throw Error("422");
        b.details = {
          name: field(d.name),
          department: field(d.department, 50),
          proof: "kupid",
        };
        b.member = await mac("event1:" + field(d.number));
      }
      if (op === "request") {
        const a = input.account || {};
        if (
          !/^\d{6,20}$/.test(a.number) ||
          !Array.isArray(input.legs) ||
          input.legs.length < 1 ||
          input.legs.length + 1 !== input.files.length
        )
          throw Error("422");
        b.cipher = await protect(
          [field(a.bank), field(a.number), field(a.holder)].join(" · "),
        );
        b.direction = field(input.direction);
        b.legs = input.legs.map((l: Body) => ({
          route: field(l.route, 80),
          won: l.won,
          method: field(l.method),
          paidAt: field(l.paidAt),
        }));
      }
      phase = "jpeg";
      const images: Uint8Array[] = input.files.map((file: string) =>
        decode(file, op === "verify"),
      );
      phase = "digest";
      const items = await Promise.all(
        images.map(async (image) => ({
          obj: crypto.randomUUID(),
          size: image.byteLength,
          digest: base64(
            new Uint8Array(
              await crypto.subtle.digest("SHA-256", new Uint8Array(image)),
            ),
          ),
        })),
      );
      // Only new forms that disclose temporary number storage opt into it.
      // verifications.details is cleared on decision or expiry.
      if (
        op === "verify" &&
        b.details.proof === "kupid" &&
        input.numberNotice === "review-v1"
      ) {
        b.details.numberCipher = await protect(
          input.details.number,
          false,
          "kupid:" + items[0].obj,
        );
      }
      phase = "batch";
      const result = await call("batch", { items });
      if (result?.admitted !== true) throw Error("503");
      b.files = items.map((item) => item.obj);
      if (op === "verify" && input.vision === "vision-v1") {
        // Failure to register consent leaves these files on the local-only path.
        await rpc(who, null, "vision", {
          action: "consent",
          payload: { version: input.vision, files: b.files },
        }).catch(() => {});
      }
      for (const [i, image] of images.entries()) {
        phase = "put";
        await storage(items[i].obj, "PUT", image);
        if (op === "verify") await hints(image);
      }
    }
    if (op === "reserve") await system("expire");
    phase = "commit";
    const out = await call(op, b);
    if (op === "reveal" && out.cipher)
      return reply({ account: await protect(out.cipher, true) });
    if (
      [
        "request",
        "reserve",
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

const scanKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
function scanOwner() {
  const owners = env("ADMIN_UIDS").split(",");
  const uid = Deno.env.get("R2_OWNER_UID") || owners[0];
  if (!uid || !owners.includes(uid)) throw Error("403");
  return uid;
}
function scanRPC(action: string, payload: Body = {}) {
  return rpc(scanOwner(), null, "worker", { action, payload }, true);
}
async function visionRPC(action: string, payload: Body = {}): Promise<Body> {
  return rpc(scanOwner(), null, "vision", { action, payload }, true).catch(
    () => ({}),
  );
}
async function runScan(req: Request) {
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
          (s: any) =>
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
