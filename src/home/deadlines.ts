/** API가 반환한 행사 상태. 최초 응답 전에는 각 값이 없을 수 있다. */
export interface EventSchedule {
  starts?: string | null;
  intake?: boolean;
  closes?: string | null;
  booking?: boolean;
  ended?: boolean;
  serverTime?: number;
}

// 일시 중지와 사전등록도 intake가 꺼진다. 마감 시각의 마지막 1ms까지 접수 가능하다.
export function applicationsClosed(m: EventSchedule) {
  return (
    !!m.closes &&
    !m.intake &&
    (m.serverTime ?? Date.now()) > Date.parse(m.closes)
  );
}

/** 신청 마감 뒤 예약을 중지하면 최종 화면을 공개한다.
 * 화면용 복사본만 변경한다. 실제 ended와 deadline은 권한과 보존 기간의 기준이다.
 */

// 신규 접수와 후원 마감 상태를 분리해 홈에 적용한다.
export function publicHomeState<T extends EventSchedule>(event: T) {
  return event.booking === false && applicationsClosed(event)
    ? { ...event, ended: true }
    : event;
}

// 이 시각에 서버를 다시 조회한다. 클라이언트 시계로 접수 권한을 바꾸지 않는다.
export function nextScheduleCheck(event: EventSchedule, now: number) {
  const { starts, closes, intake, booking, ended, serverTime } = event;
  if (ended || (!intake && booking)) return;
  const boundary = intake
    ? Date.parse(closes ?? "") + 1
    : Date.parse(starts ?? "");
  if (!Number.isFinite(boundary)) return;

  // 짧은 응답 지연은 무시하고, 기기 시계 차이가 큰 경우 서버 시간에 맞춘다.
  const skew = (serverTime ?? now) - now;
  const due = boundary - (Math.abs(skew) > 250 ? skew : 0);
  // 경계 직전 응답이 늦게 도착한 경우에만 지난 시각의 재조회를 허용한다.
  if (due >= now - 15_000) return due;
}

// 서버 시각에 지정한 일수를 더하고 한국 시각으로 표시한다.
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

// 화면에 노출할 일시를 읽기 편한 형식으로 맞춘다.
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
