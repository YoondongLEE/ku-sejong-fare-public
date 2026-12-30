// 이동 수단에 따라 영수증 발급일과 결제일을 구분한다. 식비·숙박비에는 교통 이용 기간을 적용하지 않는다.
export const travelWindow = "12월 26일~28일";
export const isExpenseKind = (method: string) =>
  method === "식비" || method === "숙박비";
export const usesTravelWindow = (method: string) =>
  ["택시", "시내버스", "지하철", "자차"].includes(method);

// 택시의 경우에만 탑승 인원을 교통수단과 함께 표시한다.
export function methodLabel(leg: { method: string; passengers?: number }) {
  return leg.method === "택시" && leg.passengers
    ? `택시 ${leg.passengers}명`
    : leg.method;
}

// 신청 항목에 맞는 이용일·발급일·결제일 명칭을 고른다.
export function dateLabel(method: string) {
  if (method === "식비") return "식사일";
  if (method === "숙박비") return "숙박일";
  if (method === "자차") return "운행일";
  return usesTravelWindow(method) ? "영수증 발급일" : "승차권·항공권 결제일";
}

// paidAt stores the use date for meals, lodging and cars, otherwise the payment or issue date.

// 같은 날짜 필드도 항목에 따라 이용일과 결제일을 구별한다.
export function receiptDate(method: string, paidAt: string) {
  if (isExpenseKind(method))
    return dateLabel(method) + " " + paidAt.slice(0, 10);
  const date = paidAt.startsWith("2026-12-23")
    ? paidAt.replace("T", " ")
    : paidAt.slice(0, 10);
  return (usesTravelWindow(method) ? dateLabel(method) : "결제일") + " " + date;
}
