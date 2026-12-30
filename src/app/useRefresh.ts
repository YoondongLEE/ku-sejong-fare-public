// 수동 새로고침과 시간·탭 전환에 따른 갱신의 수명을 관리한다.
import type { SiteState } from "../models";
import {
  useTemplateRef,
  computed,
  ref,
  watch,
  onMounted,
  onUnmounted,
  type Ref,
} from "vue";
import { actor, api, demo, init } from "../api";
import { useScheduleRefresh } from "./useScheduleRefresh";
import type Carpool from "../community/Carpool.vue";
import type { Navigation } from "./useNavigation";
import type { Session } from "./useSession";

/** 수동 갱신, 마감 시각, 탭 복귀, 주기적 조회가 한 화면의 응답 순서를 공유한다. */
export function useRefresh(
  m: Ref<SiteState>,
  navigation: Navigation,
  session: Session,
  modal: Ref<boolean>,
) {
  const { router, view, page } = navigation;
  const { run, sync, fail, busy, opened, auth, revisionId, resetForm } =
    session;
  const ready = ref(false);
  // App의 ref="board"와 직접 연결해 카풀 화면만 자체 목록을 갱신한다.
  const board = useTemplateRef<InstanceType<typeof Carpool>>("board");
  const refreshLabels = {
    idle: "",
    loading: "새로고침 중",
    success: "새로고침 완료",
    error: "새로고침 실패",
  };
  const refreshState = ref<keyof typeof refreshLabels>("idle");
  const refreshDisabled = computed(
    () => busy.value || board.value?.busy || refreshState.value === "loading",
  );
  let refreshTimer: number | undefined;
  let refreshId = 0;

  // 이전 새로고침의 완료 표시가 다음 시도에 남지 않게 한다.
  function resetRefresh() {
    refreshId++;
    window.clearTimeout(refreshTimer);
    refreshState.value = "idle";
  }
  watch([view, actor], resetRefresh);
  onUnmounted(resetRefresh);

  // 카풀 전용 갱신과 공통 갱신 중 하나만 실행한다.
  async function refreshPage() {
    if (refreshDisabled.value) return;
    window.clearTimeout(refreshTimer);
    const id = ++refreshId;
    refreshState.value = "loading";
    // Keep feedback visible even on a cache hit without delaying the data.
    const [ok] = await Promise.all([
      board.value && actor.value !== "guest"
        ? board.value.refresh()
        : run(sync),
      new Promise((resolve) => window.setTimeout(resolve, 450)),
    ]);
    if (id !== refreshId) return;
    refreshState.value = ok ? "success" : "error";
    refreshTimer = window.setTimeout(resetRefresh, 1300);
  }

  watch(view, () => {
    resetForm();
    modal.value = false;
    if (ready.value && !busy.value) sync().catch(fail);
  });
  // Keep the homepage current without reloading private histories and admin data.
  let refreshing = false;

  // 홈에서 진행한 이전 조회가 최신 회원 정보를 덮어쓰지 않게 한다.
  async function refreshHome() {
    if (document.hidden || busy.value || refreshing || view.value) return;
    refreshing = true;
    const id = revisionId();
    try {
      const summary = await api("summary");
      if (id === revisionId() && !view.value && !busy.value)
        m.value = { ...m.value, publicLists: undefined, ...summary };
    } finally {
      refreshing = false;
    }
  }
  useScheduleRefresh({
    ready,
    event: m,
    view,
    isBusy: () => busy.value || (!view.value && refreshing),
    reload: () => (view.value ? sync() : refreshHome()),
    onError: fail,
  });

  // 보이지 않는 탭과 처리 중인 화면은 주기적 조회에서 제외한다.
  function refreshCurrentView() {
    if (!view.value) refreshHome().catch(fail);
    else if (
      !document.hidden &&
      !busy.value &&
      ((view.value === "carpool" && actor.value === "guest") ||
        [
          "my",
          "sponsorships",
          "verify",
          "fare",
          "attendance",
          "request",
          "admin",
        ].includes(view.value))
    )
      sync().catch(fail);
  }

  // 탭을 숨기면 계좌를 지우고 복귀하면 현재 경로에서 필요한 항목만 조회한다.
  function hideAccount() {
    // 이체 확인에 필요한 재열람 표시는 유지하고 계좌 원문만 비운다.
    if (opened.value) opened.value.account = null;
  }
  function onVisibilityChange() {
    if (document.hidden) hideAccount();
    else if (["my", "sponsorships", "fare"].includes(page.value) && !busy.value)
      sync().catch(fail);
    else if (!view.value) refreshHome().catch(fail);
    else if (view.value === "carpool" && actor.value === "guest" && !busy.value)
      sync().catch(fail);
    else if (view.value === "verify-email" && !demo && actor.value !== "guest")
      auth("refresh");
  }

  let pollInterval: number | undefined;
  let disposed = false;
  onUnmounted(() => {
    disposed = true;
    window.clearInterval(pollInterval);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", hideAccount);
  });
  onMounted(async () => {
    await run(async () => {
      await router.isReady();
      await init();
      await sync();
    });
    ready.value = true;
    if (view.value === "verify-email" && actor.value !== "guest" && !demo)
      await auth("refresh");
    // 초기 인증을 기다리는 동안 화면이 해제되면 타이머를 설치하지 않는다.
    if (disposed) return;
    pollInterval = window.setInterval(refreshCurrentView, 60_000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", hideAccount);
  });

  return { ready, refreshLabels, refreshState, refreshDisabled, refreshPage };
}
