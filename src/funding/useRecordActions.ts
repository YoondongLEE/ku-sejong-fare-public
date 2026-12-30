// 목록의 예약·취소·송금 동작은 화면에 표시된 버전과 잔액을 함께 전송한다.
import type { FareRecord, OpenedAccount } from "../models";
import type { Ref } from "vue";
import { requestNumber } from "../shared/requestNumber";

interface RecordContext {
  readonly m: { booking?: boolean; intake?: boolean };
  readonly opened?: OpenedAccount | null;
}

type RecordTarget = Pick<
  FareRecord,
  | "id"
  | "rid"
  | "amount"
  | "direction"
  | "cancelVersion"
  | "accountVersion"
  | "goal"
  | "taxiSplit"
>;

// 확인 창의 응답을 받은 시점에 현재 계좌 열람과 예약 정보를 사용한다.
export function useRecordActions(
  props: RecordContext,
  active: Readonly<Ref<unknown>>,
  emit: (
    event: "send",
    action: string,
    body: Record<string, unknown>,
    url?: string,
  ) => void,
) {
  // 기존 신청에 분할 후원을 허용하기 전에 신청자 의사를 확인한다.
  function enableFunding(r: RecordTarget) {
    if (
      confirm(
        "분할 후원을 허용할까요? 여러 후원자에게 송금을 위한 은행·계좌번호·예금주를 순서대로 제공하고, 전액 후원 전까지 남은 금액과 증빙을 다시 게시하는 데 동의합니다. 기존 신청은 이 설정을 선택하지 않아도 전액 후원을 받을 수 있습니다.",
      )
    )
      emit("send", "enableFunding", {
        id: r.id,
        created: r.cancelVersion,
        accountVersion: r.accountVersion,
        fundingConsent: "multiple-v1",
      });
  }

  // 현재 잔액과 선택한 후원액을 함께 전달해 동시 예약 충돌을 구별한다.
  function reserve(r: RecordTarget, portion?: number) {
    if (!props.m.booking || active.value) return;
    emit(
      "send",
      "reserve",
      { id: r.id, ...(r.goal ? { portion, remaining: r.amount } : {}) },
      "/sponsorships",
    );
  }

  // 신청 취소에 따른 영향과 재신청 가능 여부를 먼저 안내한다.
  function cancelRequest(r: RecordTarget) {
    const next = props.m.intake
      ? "다시 신청하려면 사진과 계좌 정보를 새로 입력해야 합니다."
      : "지금은 새 신청을 받지 않습니다.";
    if (
      !confirm(
        `${requestNumber(r.id)} ${r.direction} · ${r.amount.toLocaleString("ko-KR")}원 신청을 취소할까요?\n${r.taxiSplit ? "본인 신청만 취소됩니다. 다른 동승자의 신청과 공동 영수증은 유지됩니다." : "매칭 목록에서 내려가고 증빙 사진과 계좌 정보가 삭제됩니다."} ${next}`,
      )
    )
      return;
    emit("send", "cancel", {
      id: r.id,
      kind: "request",
      created: r.cancelVersion,
    });
  }

  // 예약 식별자와 작업별 확인 정보를 붙여 현재 행에만 적용한다.
  function act(op: string, r: Pick<RecordTarget, "id" | "rid">, msg?: string) {
    if (msg && !confirm(msg)) return;
    emit(
      "send",
      op,
      {
        id: r.id,
        rid: r.rid,
        ...(op === "sent" && props.opened?.rid === r.rid
          ? { revealKey: props.opened?.revealKey }
          : {}),
      },
      "",
    );
  }

  return { enableFunding, reserve, cancelRequest, act };
}
