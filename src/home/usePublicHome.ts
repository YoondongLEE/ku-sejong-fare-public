// 홈 화면과 메뉴에 적용할 일정과 데모 전용 주소를 구성한다.
import { computed, type Ref } from "vue";
import { useRoute } from "vue-router";
import { demo } from "../api";
import {
  applicationsClosed,
  publicHomeState,
  type EventSchedule,
} from "./deadlines";

/** 홈과 메뉴에서만 사용하는 표시 상태. API 요청에는 원래 회원 정보를 쓴다. */
export function usePublicHome<T extends EventSchedule>(
  member: Ref<T>,
  view: Readonly<Ref<string>>,
) {
  const route = useRoute();
  // 운영 URL에 같은 쿼리가 있어도 데모 시계나 마감 화면이 적용되지 않는다.
  const preview = computed(() =>
    import.meta.env.DEV && demo ? route.query.preview : undefined,
  );
  const previewFinal = computed(() => preview.value === "closing");
  const cutoffPreview = computed(
    () => !view.value && preview.value === "cutoff",
  );
  const homeMember = computed(() => {
    if (import.meta.env.PROD) return publicHomeState(member.value);
    if (view.value || (!cutoffPreview.value && !previewFinal.value))
      return member.value;

    const closes = "2026-12-28T23:59:59.999+09:00";
    return {
      ...member.value,
      // 보고서와 같은 집계일의 수치로 전체 마감 데모의 상단 요약만 맞춘다.
      ...(previewFinal.value
        ? {
            total: 9_780_483,
            count: 405,
            verifiedCounts: { students: 298, alumni: 219 },
          }
        : {}),
      closes,
      serverTime: Date.parse(closes) + 1,
      intake: false,
      booking: !previewFinal.value,
      ended: previewFinal.value,
      deadline: null,
    };
  });
  // 전체 마감 데모에서는 다른 페이지로 옮겨도 '나눈 마음' 메뉴를 유지한다.
  const closingMenu = computed(
    () => previewFinal.value || homeMember.value.ended === true,
  );
  const closingHome = computed(() => closingMenu.value && !view.value);
  const alignedMenu = computed(
    () => closingMenu.value || applicationsClosed(homeMember.value),
  );
  const homeLink = computed(() =>
    previewFinal.value
      ? "/?preview=closing"
      : cutoffPreview.value
        ? route.fullPath
        : "/",
  );

  // 화면을 옮겨도 선택한 데모 일정이 유지되도록 링크를 구성한다.
  function menuLink(url: string) {
    if (url === "/") return homeLink.value;
    if (url === "#hearts") return homeLink.value + url;
    return previewFinal.value ? url + "?preview=closing" : url;
  }
  return {
    homeMember,
    closingMenu,
    closingHome,
    alignedMenu,
    homeLink,
    menuLink,
  };
}
