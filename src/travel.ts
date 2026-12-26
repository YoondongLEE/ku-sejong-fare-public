export const travelWindow = "12월 26일~28일";
export const localRide = (method: string) =>
  ["택시", "시내버스", "지하철"].includes(method);

// The actual travel date is on the evidence, not in paidAt.
export function receiptDate(method: string, paidAt: string) {
  const date = paidAt.startsWith("2026-12-23")
    ? paidAt.replace("T", " ")
    : paidAt.slice(0, 10);
  return (localRide(method) ? "영수증 발급일 " : "결제일 ") + date;
}
