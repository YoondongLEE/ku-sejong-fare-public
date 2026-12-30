// 현재 역할에 맞는 신청 목록과 후원 예약의 남은 시간을 계산한다.
import type { RecordState } from "../models";
import { computed, ref, watch, onUnmounted } from "vue";
import { isExpenseKind } from "../requests/travel";
/** 탭과 선택한 신청에 따라 우선 노출할 행을 바꾸되 서버가 반환한 순서는 보존한다. */
export function useRecordList(props: {
  view: string;
  selectedRequest?: number;
  m: RecordState;
}) {
  const student = computed(() => props.m.role === "student");
  const active = computed(() => props.m.rows.find((x) => x.active));
  const now = ref(Date.now());
  const timer = setInterval(() => (now.value = Date.now()), 1000);
  onUnmounted(() => clearInterval(timer));

  // 서버가 지정한 만료 시각을 최대 15분의 남은 시간으로 표시한다.
  function remaining(date: string) {
    const s = Math.min(
      15 * 60,
      Math.max(0, Math.ceil((Date.parse(date) - now.value) / 1000)),
    );
    return s
      ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")
      : "만료 · 새로고침";
  }
  const selected = computed(() =>
    props.view === "fare" && props.selectedRequest
      ? props.m.rows.find(
          (row) =>
            row.id === props.selectedRequest &&
            row.status === "OPEN" &&
            !row.reported,
        )
      : undefined,
  );
  const filter = ref("전체");
  watch(
    () => [props.view, props.selectedRequest] as const,
    ([view, id], [last, old]) => {
      if (view !== last || id !== old) filter.value = "전체";
    },
  );
  const rows = computed(() => {
    if (props.view === "fare" && filter.value !== "전체")
      return props.m.rows.filter((row) =>
        filter.value === "교통비"
          ? !isExpenseKind(row.direction)
          : filter.value === row.direction,
      );
    const first = props.view === "sponsorships" ? active.value : selected.value;
    if (!first) return props.m.rows;
    return [first, ...props.m.rows.filter((row) => row !== first)];
  });
  const previous = computed(
    () =>
      props.m.rows
        .filter(
          (row) =>
            row.status === "RECEIVED" && row.sponsorIdentity && !row.reported,
        )
        .sort(
          (a, b) =>
            Date.parse(b.sponsorSavedAt ?? "") -
            Date.parse(a.sponsorSavedAt ?? ""),
        )[0]?.sponsorIdentity,
  );
  return { student, active, now, remaining, selected, filter, rows, previous };
}
