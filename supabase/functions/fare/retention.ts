// 인증 계정의 집계·정리와 신고 처리용 확인 주소 조회를 담당한다.
import { importPKCS8, SignJWT } from "npm:jose@6.1.3";
const authProject = "ku-sejong-fare";
type SystemCall = (
  op: string,
  b?: Record<string, unknown>,
) => Promise<{ keep?: string[] }>;
const tokenURL = "https://oauth2.googleapis.com/token";

// 인증 관리 작업에 필요한 단기 접근 토큰을 얻는다.
async function accessToken(signal = AbortSignal.timeout(7000)) {
  const key = JSON.parse(Deno.env.get("FARE_AUTH_CLEANER") || "{}");
  if (
    key.type !== "service_account" ||
    key.project_id !== authProject ||
    !key.client_email?.endsWith("@" + authProject + ".iam.gserviceaccount.com")
  )
    throw Error("Check FARE_AUTH_CLEANER");
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/identitytoolkit",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(key.client_email)
    .setAudience(tokenURL)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(await importPKCS8(key.private_key, "RS256"));
  const res = await fetch(tokenURL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal,
  });
  if (!res.ok) throw Error("Auth token unavailable");
  const { access_token } = await res.json();
  if (!access_token) throw Error("Auth token missing");
  return access_token as string;
}

// 운영자 식별자 목록을 환경 설정에서 읽는다.
function adminUIDs() {
  return (Deno.env.get("ADMIN_UIDS") || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}
const accountsRoot =
  "https://identitytoolkit.googleapis.com/v1/projects/" +
  authProject +
  "/accounts:";

// 인증 사용자 목록을 마지막 페이지까지 수집한다.
async function listAuthIDs(
  headers: Record<string, string>,
  request: typeof fetch,
  signal?: AbortSignal,
) {
  const ids = new Set<string>();
  const pages = new Set<string>();
  let page = "";
  do {
    if (pages.has(page)) throw Error("Pagination repeated");
    pages.add(page);
    const query = new URLSearchParams({
      maxResults: "1000",
      fields: "users(localId),nextPageToken",
    });
    if (page) query.set("nextPageToken", page);
    const res = await request(accountsRoot + "batchGet?" + query, {
      headers,
      signal: signal ?? AbortSignal.timeout(8000),
    });
    if (!res.ok) throw Error("Auth listing failed");
    const data = await res.json();
    for (const u of data.users ?? []) {
      if (typeof u.localId !== "string" || !u.localId) {
        throw Error("Invalid UID");
      }
      ids.add(u.localId);
    }
    page = data.nextPageToken || "";
  } while (page);
  return ids;
}

// Keep the final, pre-deletion snapshot even while accounts are being removed.

// 통계가 확정되면 기존 수치를 유지하고 집계 시 운영자를 제외한다.
export async function reportAuthUsers(
  report: { frozenAt: string | null; authUsers: number | null },
  who: string,
  authorize = accessToken,
  request = fetch,
) {
  if (report.frozenAt) return report.authUsers;
  const admins = adminUIDs();
  if (
    Deno.env.get("FIREBASE_PROJECT_ID") !== authProject ||
    !admins.includes(who)
  )
    return null;
  try {
    const signal = AbortSignal.timeout(5000);
    const ids = await listAuthIDs(
      { authorization: "Bearer " + (await authorize(signal)) },
      request,
      signal,
    );
    if (!ids.has(who)) return null;
    for (const uid of admins) ids.delete(uid);
    return ids.size;
  } catch {
    // The rest of the dashboard remains usable if Firebase is unavailable.
    return null;
  }
}

// 정리 대상 계정을 확인하고 처리 결과를 서버에 기록한다.
export async function cleanAuth(
  system: SystemCall,
  authorize = accessToken,
  request = fetch,
) {
  const plan = await system("authPlan");
  if (!plan?.keep) return;
  if (
    Deno.env.get("FIREBASE_PROJECT_ID") !== authProject ||
    !Array.isArray(plan.keep) ||
    !plan.keep.length
  ) {
    throw Error("Invalid retention scope");
  }
  const admins = adminUIDs();
  const protectedIDs = plan.keep;
  if (!admins.some((uid) => protectedIDs.includes(uid))) {
    throw Error("Unconfirmed administrator");
  }
  const keep = new Set([...admins, ...plan.keep]);
  const headers = {
    authorization: "Bearer " + (await authorize()),
    "content-type": "application/json",
  };
  const ids = await listAuthIDs(headers, request);
  if (!admins.some((uid) => ids.has(uid) && protectedIDs.includes(uid))) {
    throw Error("Administrator not found");
  }
  const members = [...ids].filter((id) => !keep.has(id));
  const check = await system("authBegin", { count: members.length });
  if (!check?.keep || check.keep.some((uid: string) => !keep.has(uid))) {
    throw Error("Plan changed");
  }
  if (!members.length) {
    await system("authDone");
    return;
  }
  // Bound each run and re-list on the next scheduled run, including after failures.
  for (let offset = 0; offset < Math.min(50, members.length); offset += 5) {
    await Promise.all(
      members.slice(offset, offset + 5).map(async (localId) => {
        const res = await request(accountsRoot + "delete", {
          method: "POST",
          headers,
          body: JSON.stringify({ localId }),
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw Error("Auth removal failed");
      }),
    );
  }
}

// Query only the specified IDs. Firebase may return a subset, in any order.

// 이메일 인증을 마친 대상의 주소만 연락처로 사용한다.
export async function verifiedContacts(
  uids: string[],
  authorize = accessToken,
  request: typeof fetch = fetch,
  signal = AbortSignal.timeout(5000),
) {
  const wanted = new Set(uids);
  if (
    !wanted.size ||
    wanted.size > 100 ||
    uids.some((uid) => !uid || typeof uid !== "string")
  )
    throw Error("503");
  const token = await authorize(signal);
  const res = await request(
    accountsRoot + "lookup?fields=users(localId,email,emailVerified,disabled)",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ localId: [...wanted] }),
      signal,
    },
  );
  if (!res.ok) throw Error("503");
  const { users = [] } = await res.json();
  if (!Array.isArray(users)) throw Error("503");
  const addresses = new Map<string, string>();
  for (const u of users) {
    if (!wanted.delete(u?.localId)) throw Error("503");
    if (
      u.emailVerified === true &&
      !u.disabled &&
      typeof u.email === "string" &&
      u.email.length <= 254 &&
      /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.email)
    )
      addresses.set(u.localId, u.email.toLowerCase());
  }
  return addresses;
}

// 계좌 수정 안내를 받을 신청자 본인의 주소를 조회한다.
export async function accountRecipient(
  uid: string,
  authorize = accessToken,
  request: typeof fetch = fetch,
) {
  const addresses = await verifiedContacts(
    [uid],
    authorize,
    request,
    AbortSignal.timeout(12000),
  );
  const email = addresses.get(uid);
  if (!email) throw Error("503");
  return email;
}
