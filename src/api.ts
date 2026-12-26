import { ref } from "vue";
const env = import.meta.env;
export const demo = import.meta.env.DEV && !env.VITE_API_URL;
export const actor = ref(demo ? sessionStorage.actor || "guest" : "guest");
export const role = ref(sessionStorage.role || "student");

export const factor = ref("");
export class AdminFactorRequired extends Error {}
let auth: import("firebase/auth").Auth;
let sdk: typeof import("firebase/auth");
export async function init() {
  if (demo) return;
  if (
    !env.VITE_API_URL?.startsWith("https://") ||
    !env.VITE_FIREBASE_API_KEY ||
    !env.VITE_FIREBASE_PROJECT_ID ||
    !env.VITE_FIREBASE_APP_ID ||
    env.VITE_ORIGIN !== location.origin
  )
    throw Error("운영 설정 전입니다. 접수가 열리지 않았습니다.");
  sdk = await import("firebase/auth");
  const firebase = await import("firebase/app");
  auth = sdk.getAuth(
    firebase.initializeApp({
      apiKey: env.VITE_FIREBASE_API_KEY,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
      authDomain: env.VITE_FIREBASE_PROJECT_ID + ".firebaseapp.com",
    }),
  );
  await sdk.setPersistence(auth, sdk.browserSessionPersistence);
  await auth.authStateReady();
  if (auth.currentUser) actor.value = auth.currentUser.uid;
}
export const verified = () =>
  demo
    ? actor.value !== "guest" && !sessionStorage.pending
    : auth?.currentUser?.emailVerified;
export function switchUser(id: string) {
  actor.value = sessionStorage.actor = id;
  delete sessionStorage.pending;
  factor.value = "";
}
export async function account(action: string, email: string, password: string) {
  if (demo) {
    if (action === "logout") switchUser("guest");
    if (["login", "signup"].includes(action)) {
      switchUser("demo-" + crypto.randomUUID());
      sessionStorage.pending = "1";
    }
    if (action === "refresh") delete sessionStorage.pending;
    return;
  }
  if (!auth) throw Error("인증 설정을 확인하시기 바랍니다.");
  if (action === "logout") {
    await sdk.signOut(auth);
    actor.value = "guest";
    factor.value = "";
    return;
  }
  if (action === "reset" || action === "resend") await api("summary");
  if (action === "reset") return sdk.sendPasswordResetEmail(auth, email);
  if (action === "signup")
    await sdk.createUserWithEmailAndPassword(auth, email, password);
  if (action === "login")
    await sdk.signInWithEmailAndPassword(auth, email, password);
  const user = auth.currentUser;
  if (!user) throw Error("다시 로그인하시기 바랍니다.");
  actor.value = user.uid;
  if (action === "signup" || action === "resend") {
    auth.languageCode = "ko";
    await sdk.sendEmailVerification(user, {
      url: location.origin + "/verify-email",
    });
  }
  if (action === "refresh") {
    await user.reload();
    await user.getIdToken(true);
  }
}
export async function api(op: string, b: Record<string, unknown> = {}) {
  const token =
    !demo && op !== "summary" ? await auth?.currentUser?.getIdToken() : "";
  const read = ["summary", "offers", "me", "carpools"].includes(op);
  const res = await fetch(demo ? "/api" : env.VITE_API_URL + "/" + op, {
    method: read && !demo ? "GET" : "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(35000),
    headers: {
      "Content-Type": "application/json",
      ...(token
        ? { Authorization: "Bearer " + token, "X-Admin": factor.value }
        : {}),
    },
    body:
      read && !demo
        ? undefined
        : JSON.stringify(
            demo
              ? { who: actor.value, op, b: { key: crypto.randomUUID(), ...b } }
              : { key: crypto.randomUUID(), ...b },
          ),
  });
  if (
    op === "me" &&
    res.status === 403 &&
    (await res.json().catch(() => null))?.error === "ADMIN_FACTOR_REQUIRED"
  )
    throw new AdminFactorRequired();
  if (res.status === 429 && (await res.json()).error === "R2_LOCKED")
    throw Error(
      "증빙 업로드와 열람이 일시 중지되었습니다. 운영자 승인 후 재개됩니다.",
    );
  if (
    res.status === 422 &&
    op === "review" &&
    b.kind === "verify" &&
    b.approve === true &&
    b.kupidReviewed === true &&
    typeof b.checkNumber === "string" &&
    /^(19|20)\d{8}$/.test(b.checkNumber)
  )
    throw Error(
      "신청자가 입력한 학번과 대조에 실패했습니다. 증빙에 적힌 학번을 확인한 뒤에도 다르면 보완을 요청하세요.",
    );
  if (op === "thank" && res.status === 422)
    throw Error("감사 인사는 연락처와 링크를 빼고 120자 이내로 작성해 주세요.");
  if (res.status === 409 && op === "reserve")
    throw Error(
      "예약할 수 없는 신청입니다. 진행 중인 후원과 최신 목록을 확인해 주세요.",
    );
  if (res.status === 409 && ["sponsorPost", "withdrawSponsor"].includes(op))
    throw Error("예약 상태가 바뀌었습니다. 내 후원 내역을 확인해 주세요.");
  if (res.status === 422 && op === "sponsorPost")
    throw Error(
      "후원 정보를 확인해 주세요. 학번은 입학 연도 끝 두 자리만 입력하고 연락처와 링크는 빼 주세요.",
    );
  if (!res.ok)
    throw Error(
      (
        {
          401: "다시 로그인하시기 바랍니다.",
          403: "권한 또는 인증 정보를 확인하시기 바랍니다.",
          409: "이미 처리됐거나 중복된 요청입니다. 새로고침하시기 바랍니다.",
          422: "입력값과 증빙을 확인하시기 바랍니다.",
          429: "사용 한도에 도달했습니다. 잠시 후 다시 시도하거나 운영자에게 문의하시기 바랍니다.",
        } as Record<number, string>
      )[res.status] ||
        "연결에 실패했습니다. 내역 확인 후 다시 시도하시기 바랍니다.",
    );
  return res.json();
}
