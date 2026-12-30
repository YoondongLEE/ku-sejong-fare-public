// 계정 변경과 비동기 응답이 엇갈려도 현재 세션의 정보만 유지한다.
import type { SiteState, FareRecord, OpenedAccount } from "../models";
import { ref, watch, type Ref } from "vue";
import {
  account,
  actor,
  api,
  AdminFactorRequired,
  demo,
  factor,
  role,
  sendMail,
  verified,
} from "../api";
import { isStudentEmail } from "../account/studentEmail";
import type { Navigation } from "./useNavigation";

// 인증 SDK와 네트워크 요청은 서로 다른 형태의 오류를 반환한다.
function describeError(error: unknown) {
  const value = error && typeof error === "object" ? error : {};
  return {
    code: "code" in value ? value.code : undefined,
    name: "name" in value ? value.name : undefined,
    message:
      "message" in value && typeof value.message === "string"
        ? value.message
        : undefined,
  };
}

/** 한 탭에서 공유하는 인증과 동기화 상태. 화면에 남은 계좌는 재조회 때도 유효성을 검사한다. */
export function useSession(m: Ref<SiteState>, navigation: Navigation) {
  const {
    router,
    route,
    view,
    page,
    adminLogin,
    selectedRequest,
    toBoard,
    withRequest,
    mine,
  } = navigation;
  const opened = ref<OpenedAccount | null>(),
    busy = ref(false),
    message = ref(""),
    email = ref(""),
    password = ref("");
  const offersReady = ref(false);
  const factorInput = ref("");
  const privacyAgreed = ref(false);
  const emailInUse = ref(false);
  const noticeEmail = ref("");
  watch([email, () => route.fullPath, actor], () => {
    noticeEmail.value = "";
  });
  watch(email, () => {
    emailInUse.value = false;
  });

  // 운영자 추가 인증에 실패하면 임시 인증값을 즉시 지운다.
  async function unlock() {
    if (!factorInput.value.trim() || busy.value) return;
    await run(async () => {
      factor.value = factorInput.value.trim();
      factorInput.value = "";
      try {
        await sync();
        if (m.value.role !== "admin")
          throw Error("관리자 권한을 확인하시기 바랍니다.");
      } catch (e) {
        factor.value = "";
        throw e;
      }
    });
  }
  // 화면이나 역할을 바꾸는 동안 먼저 보낸 요청이 늦게 도착해도 새 화면을 덮지 않는다.
  let seq = 0;

  // 공개 요약·내 정보·후원 목록 중 현재 경로에 필요한 데이터를 가져온다.
  async function sync(requestId = selectedRequest.value) {
    const id = ++seq;
    // These pages can sign in and request mail even during a summary outage.
    if (view.value === "login" || view.value === "verify-email") return;
    const publicInfo = ["guide", "help", "privacy"].includes(view.value);
    const me =
      verified() &&
      !(
        !demo &&
        !factor.value &&
        (view.value === "admin" || (publicInfo && !m.value.role))
      );
    const op = !me
      ? "summary"
      : view.value === "fare" && m.value.role === "alumni"
        ? "offers"
        : "me";
    const data = await api(op, op === "offers" ? { id: requestId } : {}).catch(
      (error) => {
        if (id === seq) throw error;
      },
    );
    if (id !== seq) return;
    if (me && (!view.value || view.value === "stories"))
      Object.assign(data, await api("summary"));
    if (
      me &&
      view.value === "fare" &&
      data.role === "alumni" &&
      m.value.role !== "alumni"
    )
      Object.assign(data, await api("offers", { id: requestId }));
    if (id === seq) {
      m.value = data;
      offersReady.value = view.value === "fare" && data.role === "alumni";
      const current = opened.value;
      if (
        current &&
        !data.rows?.some(
          (r: FareRecord) =>
            r.id === current.id &&
            r.rid === current.rid &&
            r.status === "REVEALED" &&
            !r.fixReason &&
            (r.accountVersion == null ||
              r.accountVersion === current.accountVersion),
        )
      )
        opened.value = null;
    }
  }

  // 요청 실패를 사용자가 확인할 수 있는 안내로 바꾼다.
  async function fail(cause: unknown) {
    const e = describeError(cause);
    if (page.value === "signup" && e.code === "auth/email-already-in-use") {
      emailInUse.value = true;
      password.value = "";
      return;
    }
    if (cause instanceof AdminFactorRequired && actor.value !== "guest") {
      invalidate();
      factor.value = "";
      message.value = "";
      await router.replace("/admin");
      return;
    }
    if (
      actor.value !== "guest" &&
      !demo &&
      (e.message?.startsWith("권한") ||
        e.message?.startsWith("다시 로그인") ||
        e.code === "auth/user-token-expired")
    ) {
      invalidate();
      factor.value = "";
    }
    message.value = errorMessage(cause);
  }

  // 인증 오류의 종류에 따라 다음에 할 수 있는 작업을 안내한다.
  function errorMessage(cause: unknown) {
    const e = describeError(cause);
    if (e.name === "TimeoutError")
      return "서버 응답이 지연되고 있습니다. 잠시 후 새로고침 버튼으로 처리 상태를 확인해 주세요.";
    switch (e.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "로그인에 실패했습니다. 이메일 주소와 비밀번호를 확인해 주세요.";
      case "auth/missing-email":
      case "auth/invalid-email":
        return "이메일 주소를 확인해 주세요.";
      case "auth/weak-password":
      case "auth/password-does-not-meet-requirements":
        return "비밀번호가 가입 조건에 맞지 않습니다. 다른 비밀번호를 입력해 주세요.";
      case "auth/user-token-expired":
      case "auth/invalid-user-token":
      case "auth/requires-recent-login":
        return "다시 로그인해 주세요.";
      case "auth/too-many-requests":
        return "요청이 일시적으로 제한되었습니다. 잠시 기다린 뒤 다시 시도해 주세요.";
      case "auth/quota-exceeded":
        return "서비스 이용 한도에 도달했습니다. 운영자에게 문의해 주세요.";
      case "auth/network-request-failed":
        return "네트워크 연결을 확인한 뒤 다시 시도해 주세요.";
    }
    if (typeof e.code === "string" && e.code.startsWith("auth/"))
      return "인증 요청을 처리하지 못했습니다. 잠시 후 다시 시도하거나 운영자에게 문의해 주세요.";
    return e.message?.match(/[가-힣]/)
      ? e.message
      : "연결 오류 · 새로고침 후 내역을 확인하시기 바랍니다.";
  }

  // 중복 실행을 막고 성공과 실패 모두에서 대기 상태를 해제한다.
  async function run(fn: () => Promise<void>) {
    if (busy.value) return false;
    busy.value = true;
    message.value = "";
    try {
      await fn();
      return true;
    } catch (e) {
      await fail(e);
      return false;
    } finally {
      busy.value = false;
    }
  }
  const signupMinLength = 15;

  // 메일 종류별 발송 결과를 안내하고 기존 세션은 유지한다.
  async function requestMail(action: "reset" | "resend") {
    if (demo) {
      message.value = "데모에서는 메일을 보내지 않습니다.";
      return;
    }
    const success =
      action === "reset"
        ? "가입된 주소라면 비밀번호 재설정 링크가 발송됩니다. 스팸함도 확인해 주세요."
        : "인증 메일 발송을 요청했습니다.";
    try {
      await sendMail(action, email.value);
      message.value = success;
    } catch (e) {
      if (
        action === "reset" &&
        describeError(e).code === "auth/user-not-found"
      ) {
        message.value = success;
        return;
      }
      const mail = action === "reset" ? "비밀번호 재설정 메일" : "인증 메일";
      message.value = `${mail} 발송을 확인하지 못했습니다. ${errorMessage(e)}`;
    }
  }

  // 인증 결과와 가입 상태에 따라 후속 조회 및 복귀 경로를 정한다.
  async function auth(action: string) {
    if (
      action === "signup" &&
      Array.from(password.value).length < signupMinLength
    ) {
      message.value = `비밀번호를 ${signupMinLength}자 이상 입력해야 합니다.`;
      return;
    }
    await run(async () => {
      if (action === "reset" || action === "resend") {
        await requestMail(action);
        return;
      }
      if (
        action === "signup" &&
        role.value === "student" &&
        !isStudentEmail(email.value)
      )
        throw Error("고려대학교 재학생은 @korea.ac.kr 이메일로 가입해 주세요.");
      if (!demo && action === "signup" && !(await api("summary")).registration)
        throw Error("현재 신규 가입 기간이 아닙니다.");
      if (action === "signup" && !privacyAgreed.value)
        throw Error("개인정보 처리 안내를 확인하고 동의해야 합니다.");
      if (action === "signup") sessionStorage.role = role.value;
      if (action === "login") {
        factor.value = "";
        m.value = {};
        delete sessionStorage.role;
      }
      const address = email.value;
      const originalPath = route.fullPath;
      try {
        await account(action, address, password.value);
      } catch (error) {
        if (
          action !== "login" ||
          demo ||
          adminLogin.value ||
          describeError(error).code !== "auth/user-disabled"
        )
          throw error;
        password.value = "";
        if (
          actor.value === "guest" &&
          page.value === "login" &&
          route.fullPath === originalPath &&
          email.value === address
        )
          noticeEmail.value = address;
        return;
      }
      password.value = "";
      if (action === "login" && adminLogin.value && verified()) {
        await router.replace("/admin");
        return;
      }
      if (!verified()) {
        await router.replace(
          toBoard.value
            ? "/verify-email?next=carpool"
            : withRequest("/verify-email"),
        );
        if (action === "signup" && !demo) await requestMail("resend");
        if (action === "refresh")
          message.value = "인증 링크를 누른 후 다시 확인하시기 바랍니다.";
        return;
      }
      if (
        action === "refresh" &&
        sessionStorage.role &&
        !(await api("me")).role
      )
        await api("join", { role: sessionStorage.role });
      // Resolve the account before rendering the public role registration form.
      m.value = await api("me");
      await router.replace(
        toBoard.value
          ? "/carpool"
          : m.value.role === "alumni"
            ? withRequest("/fare")
            : m.value.verification === "APPROVED"
              ? mine.value
              : "/verify",
      );
      // The route watcher skips sync while the login action is busy.
      if (view.value === "fare" && m.value.role === "alumni") await sync();
    });
  }

  // 이전 요청의 순번과 계좌 정보를 폐기한다.
  function invalidate() {
    ++seq;
    m.value = {};
    opened.value = null;
  }

  // 화면 이동 후 비밀번호, 추가 인증값과 동의가 남지 않게 한다.
  function resetForm() {
    offersReady.value = false;
    emailInUse.value = false;
    opened.value = null;
    message.value = "";
    password.value = "";
    factorInput.value = "";
    privacyAgreed.value = false;
  }
  return {
    opened,
    busy,
    message,
    email,
    password,
    offersReady,
    factorInput,
    privacyAgreed,
    emailInUse,
    noticeEmail,
    unlock,
    sync,
    fail,
    run,
    auth,
    signupMinLength,
    invalidate,
    resetForm,
    revisionId: () => seq,
  };
}
export type Session = ReturnType<typeof useSession>;
