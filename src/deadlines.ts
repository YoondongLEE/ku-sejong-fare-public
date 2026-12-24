export function koreanTime(value: string | null | undefined, days = 0) {
  if (!value) return "미정";
  const timestamp = Date.parse(value) + days * 86400000;
  if (!Number.isFinite(timestamp)) return "미정";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(timestamp);
}
