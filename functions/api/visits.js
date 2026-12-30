// 운영 홈에서만 호출한다. 공개용 키로 합계 조회와 1회 증가만 요청한다.
const headers = { "Cache-Control": "no-store" };

export async function onRequest({ request, env }) {
  const origin = env.VITE_ORIGIN;
  const publishable = env.VISIT_PUBLISHABLE_KEY;
  if (
    !origin ||
    !publishable ||
    !env.VISIT_SUPABASE_ORIGIN?.startsWith("https://")
  )
    return new Response(null, { status: 503, headers });
  const endpoint = env.VISIT_SUPABASE_ORIGIN + "/rest/v1/rpc/ku_visit_total";
  const add = request.method === "POST";
  if (
    new URL(request.url).origin !== origin ||
    (!add && request.method !== "GET") ||
    (add &&
      (request.headers.get("Origin") !== origin ||
        request.headers.get("X-Visit") !== "1" ||
        (request.headers.get("Sec-Fetch-Site") || "same-origin") !==
          "same-origin"))
  ) {
    return new Response(null, { status: 403, headers });
  }
  try {
    // 브라우저의 주소, 쿠키, 회원 정보, 입력값은 전달하지 않는다.
    const res = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
      headers: { apikey: publishable, "Content-Type": "application/json" },
      body: JSON.stringify({ add_visit: add }),
    });
    if (res.ok) {
      const visits = await res.json();
      if (Number.isSafeInteger(visits) && visits > 0)
        return Response.json({ visits }, { headers });
    }
  } catch {
    /* 집계 장애는 이 경로에서만 처리한다. */
  }
  return new Response(null, { status: 503, headers });
}
