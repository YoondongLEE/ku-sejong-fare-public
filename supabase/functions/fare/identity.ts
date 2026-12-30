// Firebase 공개키 캐시는 요청 간에 재사용하고, 검증 실패 원인은 외부로 보내지 않는다.
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.3";
import { env, mac } from "./runtime.ts";
const jwks = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);
// 서명·대상 프로젝트·인증 시각을 모두 확인한 뒤 메일 식별자를 만든다.
export async function identify(req: Request) {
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
