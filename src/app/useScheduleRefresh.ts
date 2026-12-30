// 접수와 후원 마감 경계에서 최신 서버 상태를 다시 조회한다.
import { watch, type Ref } from "vue";
import { nextScheduleCheck, type EventSchedule } from "../home/deadlines";

const scheduleViews = new Set([
  "",
  "guide",
  "request",
  "attendance",
  "my",
  "fare",
  "sponsorships",
  "verify",
]);
const retryDelays = [400, 800, 1600, 3200];
const maxTimerDelay = 2_147_483_647;

interface ScheduleRefresh {
  ready: Ref<boolean>;
  event: Ref<EventSchedule>;
  view: Readonly<Ref<string>>;
  isBusy: () => boolean;
  reload: () => Promise<void>;
  onError: (error: unknown) => Promise<void>;
}

/** 접수 개시와 마감 직후에만 짧게 재조회한다. 평소 주기 갱신과는 별개다. */
export function useScheduleRefresh({
  ready,
  event,
  view,
  isBusy,
  reload,
  onError,
}: ScheduleRefresh) {
  watch(
    // 응답마다 바뀌는 serverTime을 구독하면 재시도 횟수가 계속 초기화된다.
    [
      ready,
      () => event.value.starts,
      () => event.value.closes,
      () => event.value.intake,
      () => event.value.booking,
      () => event.value.ended,
    ],
    ([loaded], _, cleanup) => {
      if (!loaded) return;
      const due = nextScheduleCheck(event.value, Date.now());
      if (due === undefined) return;
      let timer: number;
      let stopped = false;
      let attempts = 0;
      const checkSchedule = async () => {
        window.clearTimeout(timer);
        if (stopped) return;
        const delay = due - Date.now();
        if (delay <= 0 && document.hidden) return;
        if (delay > 0 || isBusy()) {
          timer = window.setTimeout(
            checkSchedule,
            delay > 0 ? Math.min(delay, maxTimerDelay) : 200,
          );
          return;
        }
        if (!scheduleViews.has(view.value)) return;
        try {
          await reload();
        } catch (error) {
          if (!stopped && attempts >= retryDelays.length) await onError(error);
        }
        // 1차 응답이 경계 직전 상태일 수 있다. 상태가 바뀌면 watch가 이전 작업을 정리한다.
        if (!stopped && attempts < retryDelays.length)
          timer = window.setTimeout(checkSchedule, retryDelays[attempts++]);
      };
      const resume = () => {
        // 홈 복귀 시에는 App에서 이미 공개 목록을 새로 불러온다.
        if (view.value && !document.hidden && Date.now() >= due)
          checkSchedule();
      };
      document.addEventListener("visibilitychange", resume);
      cleanup(() => {
        stopped = true;
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", resume);
      });
      checkSchedule();
    },
  );
}
