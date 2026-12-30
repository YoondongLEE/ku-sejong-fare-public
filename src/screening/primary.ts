// 1차 판독은 중복·충돌을 먼저 걸러 낸 뒤 학적, 현장 사진, 영수증으로 나눈다.
import { type ScanTask } from "./task.ts";
import {
  type Verdict,
  compact,
  issue,
  type Scan,
  minimum,
} from "./readings.ts";
import { reviewReceipts } from "./receipts.ts";
import { certificate } from "./certificate.ts";

// 휴대전화 상태 표시줄의 시간과 실제 촬영 시각을 구별한다.
export function inWindow(text: string) {
  const dates = [
    ...text.matchAll(
      /(?<!\d)(\d{4})\s*[년.\/-]\s*(\d{1,2})\s*[월.\/-]\s*(\d{1,2})(?!\d)/g,
    ),
  ];
  const times = [
    ...text.matchAll(
      /(?<![\d:])(?:(오전|오후)\s*)?(\d{1,2})\s*:\s*([0-5]\d)(?::([0-5]\d))?(?![\d:])/g,
    ),
  ];
  if (dates.length !== 1 || dates[0][1] !== "2026" || dates[0][2] !== "12")
    return false;
  const date = dates[0];
  // Ignore a leading phone clock only if the second time is tied to
  // the full capture date. Two times inside the photo details are ambiguous.
  if (times.length === 2) {
    const [clock, capture] = times;
    const dateEnd = date.index! + date[0].length;
    const header = text.slice(0, clock.index);
    const between = text.slice(clock.index! + clock[0].length, date.index);
    if (
      header.trim() ||
      clock[4] ||
      clock.index! >= date.index! ||
      !/(촬영|사진\s*정보|상세\s*정보)/u.test(between) ||
      capture.index! < dateEnd ||
      !/^[일\s.,()월화수목금토요·-]{0,24}$/u.test(
        text.slice(dateEnd, capture.index),
      )
    )
      return false;
    times.shift();
  }
  if (
    times.length !== 1 ||
    (times[0].index! < date.index! && !text.slice(0, times[0].index).trim())
  )
    return false;
  const day = Number(date[3]);
  const [, period, h, m, sec] = times[0];
  let hour = Number(h);
  if (period) {
    if (hour < 1 || hour > 12) return false;
    hour = (hour % 12) + (period === "오후" ? 12 : 0);
  }
  if (hour > 23) return false;
  const t = hour * 3600 + Number(m) * 60 + Number(sec || 0);
  return (day === 27 && t >= 9 * 3600) || (day === 28 && t <= 6 * 3600);
}

// 증빙 종류를 확인한 뒤 판독 근거가 부족하면 직접 검토 사유를 반환한다.
export function screen(q: ScanTask, scans: Scan[], now = Date.now()): Verdict {
  if (q.duplicate || q.details?.conflict) return issue("중복 의심");
  if (
    q.kind === "verify" &&
    scans.length === 1 &&
    (scans[0].scores !== undefined || scans[0].variants !== undefined)
  )
    return certificate(q.details, scans[0]);
  if (!scans.length || scans.some((x) => !(x.confidence >= minimum) || !x.text))
    return issue("판독 신뢰도 부족");
  const s = compact(scans[0].text),
    d = q.details;
  if (q.kind === "verify" && scans.length === 1) {
    const { text, confidence } = scans[0];
    return certificate(
      d,
      {
        text,
        confidence,
        scores: (text.match(/\S+/g) ?? []).map(() => confidence),
        variants: [],
      },
      true,
    );
  }

  if (q.kind === "attendance" && scans.length === 1) {
    if (
      !inWindow(scans[0].text) ||
      !s.includes("고려대학교세종캠퍼스") ||
      !s.includes("테니스장") ||
      !/(촬영|사진정보|상세정보)/.test(s) ||
      !/행사|총학생회|현장인증/.test(s)
    )
      return issue("촬영 일시·장소 또는 행사 표지 확인 필요");
    return issue("");
  }
  if (
    q.kind !== "request" ||
    d.status !== "REVIEW" ||
    !d.legs?.length ||
    scans.length !== d.legs.length
  )
    return issue("증빙 구성 확인 필요");
  return reviewReceipts(d.legs, scans, now);
}
