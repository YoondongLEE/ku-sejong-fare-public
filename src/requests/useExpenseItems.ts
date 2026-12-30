// 교통편 또는 식비·숙박비를 선택할 때 증빙과 동의의 연결을 유지한다.
import type { SiteState } from "../models";
import { computed, ref, watch, type Ref } from "vue";
import { demo } from "../api";
import { isExpenseKind } from "./travel";
export interface SubmissionProps {
  view: string;
  m: SiteState;
  revision?: {
    funded?: number;
    id: number;
    direction: string;
    revisionVersion: string;
  };
}

/** 영수증과 비용 항목을 같은 순서로 관리한다. 신청 내용이 바뀌면 기존 동의를 재사용하지 않는다. */
export function useExpenseItems(
  props: SubmissionProps,
  consents: {
    accountConsent: Ref<boolean>;
    disputeConsent: Ref<boolean>;
    publication: Ref<boolean>;
    verificationConsent: Ref<boolean>;
    photo: Ref<string>;
  },
) {
  const {
    accountConsent,
    disputeConsent,
    publication,
    verificationConsent,
    photo,
  } = consents;
  const category = ref(
    props.revision && isExpenseKind(props.revision.direction)
      ? props.revision.direction
      : "교통비",
  );
  const isExpense = computed(() => isExpenseKind(category.value));
  const dir = ref(
    props.revision?.direction ||
      ["오는 길", "귀가"].find(
        (d) =>
          !props.m.rows?.some(
            (x) => x.direction === d && x.status !== "NEEDS_CHANGES",
          ),
      ) ||
      "오는 길",
  );
  let legId = 0;
  const leg = (i = 0) => ({
    id: ++legId,
    method: i ? (demo ? "고속버스" : "시내버스") : "기차",
    passengers: null as number | null,
    date: demo ? "2026-12-23" : "",
    time: demo ? "20:05" : "",
    route: demo ? (i ? "조치원역 → 학교" : "서울 → 조치원역") : "",
    won: demo ? (i ? 1500 : 13800) : (null as null | number),
    photo: "",
  });

  // 새로운 비용 항목에 이전 영수증이 연결되지 않게 초기화한다.
  function newExpense() {
    const meal = category.value === "식비";
    return {
      ...leg(),
      method: category.value,
      date: demo ? "2026-12-27" : "",
      time: "",
      route: demo ? (meal ? "총회 후 저녁 식사" : "귀가 전 1박") : "",
      won: demo ? (meal ? 9000 : 55000) : null,
    };
  }
  const expense = ref(newExpense());
  watch(category, () => {
    expense.value = newExpense();
    accountConsent.value = disputeConsent.value = publication.value = false;
    agreedVersion.value = "";
  });
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const ordinary = ref(demo ? [leg(), leg(1)] : [leg()]);
  const legs = computed(() =>
    isExpense.value ? [expense.value] : ordinary.value,
  );
  watch(
    [dir, legs],
    () => {
      agreedVersion.value = "";
    },
    { deep: true },
  );

  // 이동 수단에 종속된 입력값을 새 선택에 맞춘다.
  function changeMethod(item: ReturnType<typeof leg>, event: Event) {
    const method = (event.target as HTMLSelectElement).value;
    if (method === "자차" || item.method === "자차") {
      // A fuel estimate and navigation history cannot stand in for a ticket or vice versa.
      item.photo = "";
      item.won = null;
      item.date = "";
      item.time = "";
      publication.value = false;
    }
    item.passengers = null;
    item.method = method;
  }
  const agreedVersion = ref("");
  watch(
    () => [photo.value, ...legs.value.map((l) => l.photo)],
    () => {
      verificationConsent.value = false;
      if (props.view === "request") publication.value = false;
    },
  );
  const amount = computed(() =>
    legs.value.reduce((n, x) => n + Number(x.won), 0),
  );

  return {
    dir,
    category,
    legs,
    isExpense,
    expense,
    today,
    leg,
    changeMethod,
    agreedVersion,
    amount,
  };
}
export type ExpenseItems = ReturnType<typeof useExpenseItems>;
