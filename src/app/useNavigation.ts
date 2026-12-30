// 주소와 사용자 역할로 표시할 화면, 메뉴와 복귀 경로를 결정한다.
import type { SiteState, FareRecord } from "../models";
import { computed, type Ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  House,
  UsersRound,
  BookOpen,
  ClipboardList,
  HeartHandshake,
  ShieldCheck,
} from "lucide-vue-next";
import { actor, verified } from "../api";
import { usePublicHome } from "../home/usePublicHome";

/** 같은 주소라도 로그인과 학적 상태에 따라 다음으로 보여 줄 화면이 달라진다. */
export function useNavigation(
  m: Ref<SiteState>,
  demos: { verification: boolean; account: boolean },
) {
  const router = useRouter(),
    route = useRoute();
  const titles: Record<string, string> = {
    guide: "이용 안내",
    carpool: "카풀 모집",
    stories: "선후배의 만남",
    privacy: "개인정보 처리 안내",
    help: "문의 및 신고",
    my: "내 요청",
    fare: "동문 후원",
    sponsorships: "후원 내역",
    request: "지원 신청",
    attendance: "지원 신청",
    verify: "자격 인증",
    admin: "관리자 대시보드",
    login: "로그인",
    signup: "회원가입",
    "verify-email": "이메일 인증",
  };
  if (demos.verification) titles["demo-verify"] = "자격 인증";
  if (demos.account) titles["demo-account"] = "계좌 수정 체험";
  const view = computed(() => String(route.params.view || ""));
  const {
    homeMember,
    closingMenu,
    closingHome,
    alignedMenu,
    homeLink,
    menuLink,
  } = usePublicHome(m, view);
  const toBoard = computed(
    () => view.value === "carpool" || route.query.next === "carpool",
  );
  const adminLogin = computed(
    () => view.value === "login" && route.query.next === "admin",
  );
  const selectedRequest = computed(() => {
    const id = route.query.request;
    if (!["fare", "login", "signup", "verify-email"].includes(view.value))
      return;
    if (
      typeof id === "string" &&
      /^[1-9]\d{0,9}$/.test(id) &&
      Number(id) <= 2147483647
    )
      return Number(id);
  });

  // 로그인과 가입을 거친 뒤에도 선택한 신청으로 돌아갈 수 있게 한다.
  function withRequest(path: string) {
    return selectedRequest.value
      ? path + "?request=" + selectedRequest.value
      : path;
  }
  const signupLink = computed(() =>
    toBoard.value ? "/signup?next=carpool" : withRequest("/signup"),
  );
  const loginLink = computed(() =>
    view.value === "admin"
      ? "/login?next=admin"
      : toBoard.value
        ? "/login?next=carpool"
        : withRequest("/login"),
  );
  const mine = computed(() =>
    m.value.role === "admin"
      ? "/admin"
      : m.value.role === "alumni"
        ? "/sponsorships"
        : "/my",
  );
  const nav = computed(
    () =>
      [
        ["/", "홈", House],
        ["/guide", "이용 안내", BookOpen],
        closingMenu.value
          ? (["#hearts", "나눈 마음", HeartHandshake] as const)
          : (["/fare", "후원하기", HeartHandshake] as const),
        ["/stories", titles.stories, UsersRound],
        [
          mine.value,
          m.value.role === "admin"
            ? "관리자"
            : m.value.role === "alumni"
              ? "내 후원"
              : "내 요청",
          m.value.role === "admin" ? ShieldCheck : ClipboardList,
        ],
      ] as const,
  );
  const page = computed(() => {
    const v = view.value;
    if (demos.verification && v === "demo-verify") return v;
    if (demos.account && v === "demo-account") return v;
    if (v === "stories") return v;
    if (
      !titles[v] ||
      ["guide", "help", "privacy", "login", "signup", "verify-email"].includes(
        v,
      )
    )
      return v;
    if (actor.value === "guest") return v === "carpool" ? v : "guest";
    if (!verified()) return "verify-email";
    if (v === "admin") return m.value.role === "admin" ? "admin" : "factor";
    if (!m.value.role) return "enroll";
    if (v === "carpool") return v;
    if (
      m.value.role === "admin" ||
      (["fare", "sponsorships"].includes(v) && m.value.role !== "alumni") ||
      (["request", "attendance", "my"].includes(v) &&
        m.value.role !== "student")
    )
      return "wrong";
    if (m.value.role === "alumni") return v === "verify" ? "sponsorships" : v;
    if (m.value.verification !== "APPROVED") return "verify";
    if (v === "attendance") return "request";
    return v;
  });
  const revision = computed(() =>
    page.value === "request" && typeof route.query.revise === "string"
      ? m.value.rows?.find(
          (row): row is FareRecord & { revisionVersion: string } =>
            String(row.id) === route.query.revise &&
            row.status === "NEEDS_CHANGES" &&
            typeof row.revisionVersion === "string" &&
            row.revisionVersion.length > 0,
        )
      : undefined,
  );
  const status = computed(() =>
    page.value === "verify" ? (m.value.verification ?? "") : "",
  );

  return {
    router,
    route,
    titles,
    view,
    homeMember,
    closingMenu,
    closingHome,
    alignedMenu,
    homeLink,
    menuLink,
    toBoard,
    adminLogin,
    selectedRequest,
    withRequest,
    signupLink,
    loginLink,
    mine,
    nav,
    page,
    revision,
    status,
  };
}
export type Navigation = ReturnType<typeof useNavigation>;
