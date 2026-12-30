// 계정별 안내를 요청한 사용자의 확인 절차를 처리하고 응답 캐시를 막는다.
// The account and notice are provisioned only in the production Pages secret.
// No password or Firebase credential is accepted by this route.
const origin = "https://ku-sejong-fare.pages.dev";

// 계정별 응답을 캐시하지 않도록 공통 헤더를 설정한다.
function reply(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

// 허용된 출처와 입력을 확인한 후 계정 안내 요청을 처리한다.
export async function onRequest({ request, env }) {
  if (
    request.method !== "POST" ||
    new URL(request.url).origin !== origin ||
    request.headers.get("Origin") !== origin ||
    request.headers.get("Content-Type")?.split(";")[0] !== "application/json"
  )
    return reply({}, 403);
  let input;
  try {
    const length = Number(request.headers.get("Content-Length"));
    if (!length || length > 768) return reply({}, 400);
    input = await request.json();
  } catch {
    return reply({}, 400);
  }
  const { action, email, code } = input || {};
  // This status is global. It must never reveal whether an address is listed.
  if (action === "status") return reply({ ready: !!env.ACCOUNT_NOTICE });
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !["request", "verify"].includes(action) ||
    (action === "verify" &&
      (typeof code !== "string" || !/^[0-9]{8}$/.test(code)))
  )
    return reply({}, 400);
  try {
    const config = JSON.parse(env.ACCOUNT_NOTICE);
    if (
      !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(
        config.endpoint,
      ) ||
      !config.reason ||
      !config.uid ||
      !config.email
    )
      throw Error();
    const match = email.trim().toLowerCase() === config.email;
    // Never forward other users' addresses. Keep the same round trip for every address.
    const result = await fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        uid: config.uid,
        email: match ? config.email : "",
        code: action === "verify" ? code : undefined,
      }),
      signal: AbortSignal.timeout(18000),
      redirect: "manual",
    });
    const location = result.headers.get("location");
    if (
      result.status !== 302 ||
      !location ||
      new URL(location).origin !== "https://script.googleusercontent.com"
    )
      throw Error();
    const response = await fetch(location, {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data?.version !== 1) throw Error();
    if (action === "request") return reply({ accepted: true });
    return match && data.verified === true
      ? reply({ reason: config.reason })
      : reply({});
  } catch {
    return reply({}, 503);
  }
}
