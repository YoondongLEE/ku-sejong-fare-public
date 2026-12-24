import { importPKCS8, SignJWT } from "npm:jose@6.1.3";
const authProject = "ku-sejong-fare";
type SystemCall = (op: string, b?: Record<string, unknown>) => Promise<any>;
const tokenURL = "https://oauth2.googleapis.com/token";
async function accessToken() {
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
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw Error("Auth token unavailable");
  const { access_token } = await res.json();
  if (!access_token) throw Error("Auth token missing");
  return access_token as string;
}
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
  const admins = (Deno.env.get("ADMIN_UIDS") || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!admins.some((uid) => plan.keep.includes(uid))) {
    throw Error("Unconfirmed administrator");
  }
  const keep = new Set([...admins, ...plan.keep]);
  const root =
    "https://identitytoolkit.googleapis.com/v1/projects/" +
    authProject +
    "/accounts:";
  const headers = {
    authorization: "Bearer " + (await authorize()),
    "content-type": "application/json",
  };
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
    const res = await request(root + "batchGet?" + query, {
      headers,
      signal: AbortSignal.timeout(8000),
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
  if (!admins.some((uid) => ids.has(uid) && plan.keep.includes(uid))) {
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
        const res = await request(root + "delete", {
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
