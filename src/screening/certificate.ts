// 신청자의 증빙 종류를 먼저 확인하고, KUPID 화면과 증명서 양식을 별도로 검사한다.
import { type ScanDetails } from "./task.ts";
import {
  type Verdict,
  compact,
  issue,
  type Scan,
  minimum,
  agreedNameMinimum,
  scoredText,
} from "./readings.ts";
import { departmentScore, alumniDepartments } from "./departments.ts";
import { academicRecord } from "./academicRecord.ts";

const nameField = /(?:성명|이름)(?:[(（]한글[)）])?[:：·.ㆍ|﹕︓∶]{0,2}/g;
const nextField =
  /^(?:학번|소속|학과|생년|주민|성별|전공|대학|학위|입학|졸업|국적|주소|학적|발급번호|증서번호)/u;

// A crop can supply only a complete name. Neither the expected name nor its
// length is sent to the worker. Require agreement across both language models.

// 이름 영역을 별도로 판독한 결과를 확인한다.
function focusedName(focus: NonNullable<Scan["focus"]>, name: string) {
  const matches = [-1, -1];
  let conflict = false,
    label = false;
  for (const kind of ["row", "value", "word", "normal"] as const) {
    const readings = focus[kind];
    if (readings === undefined) continue;
    if (!Array.isArray(readings) || readings.length !== 2) return;
    for (const [model, pass] of readings.entries()) {
      const parsed = scoredText(pass, 512);
      if (!parsed) return;
      const { s, scores } = parsed;
      const labels = [...s.matchAll(nameField)];
      if (labels.length > 1) return;
      if (kind === "row" && !labels.length) continue;
      if (kind === "row") label = true;
      if (kind !== "row" && labels.length) continue;
      const start =
        kind === "row"
          ? labels[0].index! + labels[0][0].length
          : s.match(/^(?:[(（]한글[)）])?[:：·.ㆍ|﹕︓∶]{0,2}/)![0].length;
      const value = s.slice(start);
      const rest = value.slice(name.length);
      if (
        value.startsWith(name) &&
        (!rest ||
          nextField.test(rest) ||
          /^[(（]\p{Script=Han}+[)）]/u.test(rest))
      ) {
        const score =
          scores.slice(start, start + name.length).reduce((a, b) => a + b, 0) /
          name.length;
        matches[model] = Math.max(matches[model], score);
      } else if (
        /^[가-힣]{2,6}$/.test(value) &&
        scores.slice(start).every((x) => x >= agreedNameMinimum)
      ) {
        conflict = true;
      }
    }
  }
  return { matches, conflict, label };
}

// A single OCR row can merge the widely spaced label with the student's
// name. Require the whole name in both
// models at all three value-only scales. Never waive a full-page conflict.

// 증명서의 개별 칸과 전체 판독 결과를 대조한다.
function confirmsCertificateCell(scan: Scan, name: string) {
  const page = scan.certificateRows?.[1];
  const focus = scan.focus;
  if (!page || !focus || !/^[가-힣]{2,6}$/u.test(name)) return false;
  // Sparse OCR can omit the name or merge it with the next field. Never
  // accept a shorter substring of another name, or multiple occurrences.
  const parsed = scoredText(page);
  if (!parsed || !focus.row || focus.row.length !== 2) return false;
  const at = parsed.s.indexOf(name);
  if (at !== parsed.s.lastIndexOf(name)) return false;
  for (const raw of page.text.split("\n")) {
    const line = compact(raw).replace(/^(?:성명|이름)[:：]?/u, "");
    const i = line.indexOf(name);
    if (i < 0) continue;
    const rest = line.slice(i + name.length);
    if (
      /[가-힣]$/u.test(line.slice(0, i)) ||
      (/^[가-힣]/u.test(rest) && !nextField.test(rest))
    )
      return false;
  }
  return (
    [focus.value, focus.word, focus.normal].every(
      (pair) =>
        pair?.length === 2 &&
        pair.every((pass) => {
          const cell = scoredText(pass, 32);
          return (
            cell?.s === name &&
            cell.scores.reduce((a, b) => a + b, 0) / name.length >= minimum
          );
        }),
    ) &&
    focus.row?.every((pass) => {
      const row = scoredText(pass, 512)?.s;
      const value = row?.replace(/^(?:성명|이름)[:：]?/u, "");
      return (
        value &&
        value !== row &&
        value.length === name.length &&
        [...value].filter((c, i) => c !== name[i]).length <= 1
      );
    })
  );
}

// 증명서와 포털 화면을 구분하고 문서에 필요한 근거를 검사한다.
export function certificate(
  d: ScanDetails,
  scan: Scan,
  legacy = false,
): Verdict {
  if (!d?.name || !d.department) return issue("이름 또는 소속 확인 필요");
  const student = d.role === "student";
  const graduatePortal = d.role === "alumni" && d.proof === "kupid";
  if ((student || graduatePortal) && !d.known) return issue("학번 확인 필요");
  if (!["student", "alumni"].includes(d.role ?? ""))
    return issue("학적 상태 확인 필요");
  const name = compact(d.name),
    department = compact(d.department);
  if (
    !name ||
    !department ||
    !Array.isArray(scan.variants) ||
    scan.variants.length !== (legacy ? 0 : 2)
  )
    return issue("증명서 판독 정보 확인 필요");
  if (student || graduatePortal) {
    if (d.proof !== "kupid") return issue("KUPID 학적정보 재제출 필요");
    return academicRecord(name, department, scan, graduatePortal);
  }
  const fields = { 학교: -1, 증명서: -1, 이름: -1, 학과: -1 };
  let nameMinimum = minimum;
  let nameLabel = false;
  const titles = new Set<string>();
  const extra = scan.certificateRows;
  if (
    extra !== undefined &&
    (!Array.isArray(extra) ||
      extra.length !== 2 ||
      scoredText(extra[0], 32)?.s !== "졸업증명서")
  )
    return issue("증명서 판독 정보 확인 필요");
  for (const pass of [scan, ...scan.variants, ...(extra ?? [])]) {
    const parsed = scoredText(pass);
    if (!parsed) return issue("증명서 판독 정보 확인 필요");
    const { s, scores } = parsed;
    const lineEnds = new Set<number>();
    let offset = 0;
    for (const line of pass.text.split("\n")) {
      offset += compact(line).length;
      lineEnds.add(offset);
    }
    if (
      /제적|자퇴|견본|예시|샘플|미납|졸업예정|수료예정|발급취소|사본확인용|미재학|재학증명서발급신청/.test(
        s,
      )
    )
      return issue("증명서 원본 확인 필요");

    // 학과 구분 기호를 점수에서 제외하고 같은 필드의 가장 높은 일치 점수를 유지한다.
    function record(field: keyof typeof fields, index: number, length: number) {
      const values = scores.slice(index, index + length);
      const score =
        field === "학과"
          ? departmentScore(s.slice(index, index + length), values)
          : values.reduce((a, b) => a + b, 0) / length;
      fields[field] = Math.max(fields[field], score);
    }

    // 실제로 일치한 문자열 구간에서만 항목의 판독 점수를 얻는다.
    function literal(field: keyof typeof fields, value: string) {
      for (
        let i = s.indexOf(value);
        i >= 0;
        i = s.indexOf(value, i + value.length)
      )
        record(field, i, value.length);
    }
    literal("학교", "고려대학교");
    alumniDepartments(s, lineEnds, department, name, record);
    for (const m of s.matchAll(
      /졸업증명서|재학증명서|휴학증명서|수료증명서|졸업유예증명서|학사학위취득유예확인서/g,
    )) {
      titles.add(m[0]);
      if (titles.size > 1 || (m[0] === "졸업증명서") !== (d.role === "alumni"))
        return issue("학적 상태 불일치");
      // A file name on the PDF viewer toolbar is not a title in the document.
      if (!/^\.(pdf|jpg|png|jpeg)/i.test(s.slice(m.index! + m[0].length)))
        record("증명서", m.index!, m[0].length);
    }
    const labels = [...s.matchAll(nameField)];
    if (labels.length) nameLabel = true;
    if (labels.length > 1) return issue("성명 중복 확인 필요");
    for (const m of labels) {
      const start = m.index! + m[0].length;
      const rest = s.slice(start + name.length);
      if (
        s.startsWith(name, start) &&
        (lineEnds.has(start + name.length) ||
          rest.startsWith(department) ||
          nextField.test(rest) ||
          /^[^\p{L}\p{N}]/u.test(rest))
      )
        record("이름", start, name.length);
      else if (
        scores.length >= start + name.length &&
        scores
          .slice(start, start + name.length)
          .every((x) => x >= agreedNameMinimum)
      )
        return issue("성명 불일치 확인 필요 · 증명서 본문");
    }
  }
  let nameReason = nameLabel ? "성명 대조" : "성명 항목";
  if (scan.focus !== undefined) {
    if (
      !scan.focus ||
      typeof scan.focus !== "object" ||
      Array.isArray(scan.focus)
    )
      return issue("성명 판독 정보 확인 필요");
    const result = focusedName(scan.focus, name);
    if (!result) return issue("성명 판독 정보 확인 필요");
    if (result.conflict && !confirmsCertificateCell(scan, name))
      return issue(
        "성명 불일치 확인 필요 · " +
          (!extra
            ? "제목 또는 배경"
            : !extra[1].text.split("\n").some((line) => compact(line) === name)
              ? "보정 본문"
              : "이름 칸 재판독"),
      );
    const { matches, label } = result;
    if (nameLabel || label) {
      const best = Math.max(...matches);
      // Each slot is a different OCR model, not a second pass of the same model.
      if (matches.every((v) => v >= agreedNameMinimum))
        nameMinimum = agreedNameMinimum;
      if (matches.every((v) => v >= 0) || fields.이름 >= 0)
        fields.이름 = Math.max(fields.이름, best);
      if (best >= 0) nameReason = "성명 재판독 결과 불일치";
      else if (!scan.focus.row) nameReason = "성명 줄 위치";
      else nameReason = "성명 전체 일치 미확인";
    }
  }
  const missing = [],
    weak = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value < 0) missing.push(key === "이름" ? nameReason : key);
    else if (value < (key === "이름" ? nameMinimum : minimum))
      weak.push(key + "(" + Math.floor(value) + "점)");
  }
  return missing.length || weak.length
    ? issue(
        [
          missing.length ? "확인 필요 · " + missing.join(", ") : "",
          weak.length ? "신뢰도 부족 · " + weak.join(", ") : "",
        ]
          .filter(Boolean)
          .join(" / "),
      )
    : issue("");
}
