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

// Group the month/day and time so neither breaks mid-phrase on small screens.
export function displayTime(value: string, days = 0) {
  const full = koreanTime(value, days);
  if (full === "미정") return full;
  const [, month, day, clock] = full.split(" ");
  const [hour, minute, second] = clock.split(":");
  const period = Number(hour) < 12 ? "오전" : "오후";
  const time = Number(hour) % 12 || 12;
  const suffix =
    second !== "00"
      ? `:${minute}:${second}`
      : minute !== "00"
        ? `:${minute}`
        : "시";
  return `${month}\u00a0${day} ${period}\u00a0${time}${suffix}`;
}
