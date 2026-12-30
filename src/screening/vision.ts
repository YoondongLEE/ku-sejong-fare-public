// 재판독 요청을 제한하고, 두 번째 결과가 기존 판독과 충돌하면 원래 검토 사유를 유지한다.
import { type ScanTask } from "./task.ts";
import {
  type Verdict,
  compact,
  type Reading,
  type Scan,
  minimum,
  scoredText,
} from "./readings.ts";
import { receiptStatus, unusableTrip } from "./receipts.ts";
import { conflictingGraduateStatus } from "./profile.ts";
import { certificate } from "./certificate.ts";
import { screen } from "./primary.ts";

// Second readings are requested only by the authenticated worker. Never send a
// duplicate, a definite exclusion, or a successful image to a second provider.

// 추가 판독으로 확인 가능한 증빙만 선별한다.
export function visionCandidates(
  task: ScanTask,
  scans: Scan[],
  primary: Verdict,
  now = Date.now(),
): number[] {
  if (
    !primary.issue ||
    task.duplicate ||
    task.details?.conflict ||
    !scans.length ||
    scans.length > 3
  )
    return [];
  // The first OCR can misread the profile row beside a masked portrait.
  // Retry only student KUPID. Vision must independently match the full name.
  if (
    primary.issue.includes("성명 불일치") &&
    !(
      task.kind === "verify" &&
      task.details?.role === "student" &&
      task.details.proof === "kupid" &&
      task.details.known === true &&
      primary.issue.startsWith("KUPID 확인 필요 · ")
    )
  )
    return [];
  if (
    /중복|대학원|학적 상태 불일치|성명 재판독 결과 불일치|학번 판독 결과 불일치|증빙 구성|증명서 원본|학번 확인 필요/.test(
      primary.issue,
    )
  )
    return [];
  const texts = scans
    .flatMap((s) => [
      s,
      ...(s.variants ?? []),
      ...(s.academicBest ? [s.academicBest] : []),
    ])
    .map((s) => compact(s.text));
  if (
    texts.some((t) =>
      /(?<!\d)\d{6}[-‐]?[1-8]\d{6}(?!\d)|(?:\d{4}-){3}\d{4}|견본|예시|샘플|발급취소/.test(
        t,
      ),
    )
  )
    return [];
  if (task.kind === "verify" && scans.length === 1) {
    if (task.details?.role === "alumni" && task.details.proof === "kupid") {
      const state = scans[0].portal?.status?.text;
      if (
        !task.details.known ||
        (state && compact(state) !== "졸업") ||
        texts.some(
          (t) =>
            conflictingGraduateStatus(t) ||
            /대학원|석사|박사|사용자정보|증명서|졸업생카드/.test(t),
        )
      )
        return [];
    } else if (task.details?.role === "student") {
      if (task.details.proof !== "kupid" || !task.details.known) return [];
      const state = scans[0].portal?.status?.text;
      if (
        state &&
        /제적|졸업(?!유예)|자퇴|미재학|수료예정/.test(compact(state))
      )
        return [];
      if (
        texts.some((t) =>
          /대학원|석사|박사|수료후연구|사용자정보|증명서|\d학[년기][:：]?(제적|졸업(?!유예)|자퇴|미재학|수료예정)/.test(
            t,
          ),
        )
      )
        return [];
    } else if (
      task.details?.role !== "alumni" ||
      texts.some((t) =>
        /졸업예정|재학증명서|휴학증명서|수료증명서|졸업생카드|학위수여증/.test(
          t,
        ),
      )
    )
      return [];
    return [0];
  }
  if (task.kind === "attendance" && scans.length === 1) return [0];
  if (
    task.kind !== "request" ||
    task.details?.status !== "REVIEW" ||
    task.details?.legs?.length !== scans.length
  )
    return [];
  if (scans.some((s) => unusableTrip(receiptStatus(s.text)))) return [];
  const legs = task.details.legs;
  return scans.flatMap((s, i) =>
    legs.some(
      (leg) =>
        !screen(
          { ...task, details: { ...task.details, legs: [leg] } },
          [s],
          now,
        ).issue,
    )
      ? []
      : [i],
  );
}

// The second provider must satisfy the same checks on its own. Do not merge
// partial words, switch out conflicting values, or create fake model votes.

// 첫 판독과 추가 판독이 충돌하면 자동 승인 근거로 쓰지 않는다.
export function visionDecision(
  task: ScanTask,
  scans: Scan[],
  primary: Verdict,
  indexes: number[],
  secondary: Reading[],
  now = Date.now(),
): Verdict {
  if (
    !Array.isArray(secondary) ||
    secondary.length !== indexes.length ||
    !indexes.length ||
    indexes.join() !== visionCandidates(task, scans, primary, now).join()
  )
    return primary;
  const readings: Reading[] = [];
  for (const raw of secondary) {
    if (
      typeof raw?.text !== "string" ||
      !raw.text ||
      !Number.isFinite(raw.confidence) ||
      raw.confidence > 100 ||
      raw.confidence < minimum ||
      !scoredText(raw)
    )
      return primary;
    readings.push({
      text: raw.text,
      confidence: raw.confidence,
      scores: raw.scores,
    });
  }
  if (task.kind === "verify") {
    const result = certificate(
      task.details,
      { ...readings[0], variants: [] },
      true,
    );
    if (result.issue) return primary;
    if (task.details.proof === "kupid") {
      if (
        !result.checkNumber ||
        (primary.checkNumber && primary.checkNumber !== result.checkNumber)
      )
        return primary;
      const p = scans[0].portal;
      const status = p?.status?.text;
      const second = compact(readings[0].text);
      if (
        !(
          task.details.role === "alumni"
            ? /\d{1,2}학[년기][:：]?졸업(?=개인정보변경|학과[\/／]?전공|$|[^가-힣])/u
            : /\d{1,2}학[년기](?:재학|휴학|수료|초과학기|졸업유예|학사학위취득유예)/
        ).test(second) ||
        /대학원|석사|박사|사용자정보|증명서|예시|견본|샘플|제적|자퇴|미재학/.test(
          second,
        )
      )
        return primary;
      if (
        status &&
        /^(재학|휴학|수료|초과학기|졸업유예|학사학위취득유예|졸업)$/.test(
          compact(status),
        ) &&
        !second.includes(p!.grade + compact(status))
      )
        return primary;
      if (p)
        for (const id of [p.original, p.digits]) {
          const value = scoredText(id, 32);
          if (
            value &&
            /^(19|20)\d{8}$/.test(value.s) &&
            value.s !== result.checkNumber &&
            value.scores.every((c) => c >= minimum)
          )
            return primary;
        }
    }
    return result;
  }
  const revised = [...scans];
  for (const [i, index] of indexes.entries()) {
    const prior = scans[index],
      fresh = readings[i];
    if (task.kind === "request") {
      // A clearly read price, order reference or date must not change.
      const read = compact(prior.text),
        other = compact(fresh.text);
      const values =
        read.match(
          /(?:결제금액|결제총액|총결제액|승인금액|실결제액)[:：₩]?[\d,]+원|(?:승인번호|승차권번호|거래번호)[:：]?\d{5,}|\d{4}[년.\/-]\d{1,2}[월.\/-]\d{1,2}/g,
        ) ?? [];
      if (values.some((v) => !other.includes(v))) return primary;
    }
    revised[index] = fresh;
  }
  const result = screen(task, revised, now);
  return result.issue ? primary : result;
}
