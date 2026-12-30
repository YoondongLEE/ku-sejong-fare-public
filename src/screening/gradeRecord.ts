// 학년 옆 상태와 해당 학생의 기본정보가 같은 블록에 있을 때의 판독 경로다.
import {
  type Verdict,
  compact,
  issue,
  type Reading,
  type Scan,
  minimum,
  agreedNameMinimum,
  scoredText,
} from "./readings.ts";
import {
  departmentKey,
  departmentScores,
  departmentScore,
  portalDepartment,
} from "./departments.ts";
import {
  studentNumbers,
  profileRowName,
  confirmsProfileName,
  programFields,
} from "./profile.ts";
import { minimumScore, validNumber } from "./gradeFields.ts";
import { resolveGradeNumber } from "./gradeNumber.ts";
import { reviewGradeName } from "./gradeName.ts";
import { croppedProfile } from "./layouts.ts";

// A worker-only layout links a name, number, and the status beside the grade.
// The PC form has its department and degree in the same horizontal band.
// 학년·학기 옆의 현재 상태를 기준으로 판단한다. 휴복학 이력 문구만으로 상태를 바꾸지 않는다.
export function gradeRecord(
  name: string,
  department: string,
  scan: Scan,
  readings: Reading[],
  graduate: boolean,
): Verdict {
  const p = scan.portal!;
  const pages = readings.map((r) => scoredText(r));
  const person = scoredText(p.name, 32);
  const status = scoredText(p.status, 32);
  const id = scoredText(p.digits, 32);
  const original = scoredText(p.original, 32);
  const program =
    p.desktop && p.program ? scoredText(p.program, 512) : undefined;
  if (
    typeof p.desktop !== "boolean" ||
    !/^\d{1,2}학(년|기)$/.test(p.grade) ||
    pages.some((v) => !v) ||
    !person ||
    !status ||
    !id ||
    !original ||
    (p.desktop && !program)
  )
    return issue("학적정보 배치 판독 확인 필요");
  if (graduate && status.s !== "졸업")
    return issue("KUPID 졸업 상태 확인 필요");
  if (
    !graduate &&
    !/^(재학|휴학|수료|초과학기|졸업유예|학사학위취득유예)$/.test(status.s)
  )
    return issue("학부 학적 상태 확인 필요 · 학년 옆 상태");

  // 번호가 상충하면 즉시 보류한다. 그 외에는 이름, 학과와 과정 순으로 대조한다.
  const fields = {
    scan,
    readings,
    pages,
    person,
    status,
    id,
    original,
    name,
    graduate,
  };
  const identity = resolveGradeNumber(fields);
  if ("issue" in identity) return identity;
  const { number } = identity;
  const profile = reviewGradeName(fields, number, department);
  if ("issue" in profile) return profile;
  const {
    joinedGender,
    cellPairs,
    conflictingProfile,
    otherProfileName,
    confirmedCell,
    consistentProfile,
    separated,
    verifiedRow,
    breadcrumbName,
  } = profile;

  let enrolledWithClippedCourse = false;
  let deptScore = -1,
    degreeScore = -1,
    school = -1,
    title = -1,
    change = false,
    basic = false;
  const majors: { value: string; scores: number[] }[] = [];
  const score = (
    v: NonNullable<ReturnType<typeof scoredText>>,
    start: number,
    n: number,
  ) => v.scores.slice(start, start + n).reduce((a, b) => a + b, 0) / n;
  for (const v of pages) {
    if (!v) continue;
    const s = v.s;
    if (s.includes("개인정보변경")) change = true;
    const basicIndex = s.indexOf("기본정보");
    if (basicIndex >= 0 && score(v, basicIndex, 4) >= minimum) basic = true;
    const index = s.indexOf("학적정보");
    if (index >= 0) title = Math.max(title, score(v, index, 4));
    for (const heading of s.matchAll(/학사행정|KUPID|ams\.korea\.ac\.kr/gi)) {
      if (heading.index! >= index) break;
      school = Math.max(school, score(v, heading.index!, heading[0].length));
    }
    for (const m of s.matchAll(
      /\d{1,2}학(?:년|기)(재학|휴학|수료|초과학기|졸업유예|학사학위취득유예)(?!연한)/g,
    )) {
      if (m[1] !== status.s) return issue("학적 상태 불일치");
    }
  }
  for (const v of program ? [program] : pages) {
    if (!v) continue;
    const { major, degree, clipped } = programFields(v.s);
    if (degree)
      degreeScore = Math.max(
        degreeScore,
        score(v, degree.start, degree.value.length),
      );
    if (!major?.value) continue;
    const { value, start: valueStart } = major;
    majors.push({
      value: departmentKey(value),
      scores: departmentScores(
        value,
        v.scores.slice(valueStart, valueStart + value.length),
      ),
    });
    const part = portalDepartment(value, department);
    if (part) {
      if (clipped && status.s === "재학" && minimumScore(status) >= minimum)
        enrolledWithClippedCourse = true;
      const start = valueStart + value.indexOf(part);
      deptScore = Math.max(
        deptScore,
        departmentScore(part, v.scores.slice(start, start + part.length)),
      );
    }
  }
  // Require an exact full department in one pass. A single uncertain
  // syllable may lower its mean only if the other passes agree everywhere
  // else. Never substitute a character or accept a high-confidence conflict.
  const corroborated =
    !p.desktop &&
    departmentKey(department).length >= 5 &&
    majors.some(({ value, scores }) => {
      if (
        value !== departmentKey(department) ||
        scores.reduce((a, b) => a + b, 0) / scores.length < 80
      )
        return false;
      const weak = scores.findIndex((v) => v < 80);
      if (weak < 0 || scores.filter((v) => v < 80).length !== 1) return false;
      const others = majors.filter(
        (m) => m.value.length === value.length && m.scores !== scores,
      );
      return (
        others.length >= 2 &&
        others.every((m) =>
          m.scores.every((confidence, i) =>
            i === weak
              ? confidence < 80 || m.value[i] === value[i]
              : confidence >= 80 && m.value[i] === value[i],
          ),
        )
      );
    });
  // A scrolled profile may lose 기본정보 and part of the school logo.
  // Require both row models to read the same portal breadcrumb, identity,
  // badge and program, plus independent reads of both native name crops.
  const scrolledEnrollment =
    !graduate &&
    !p.desktop &&
    !basic &&
    change &&
    title >= minimum &&
    person.s === name &&
    minimumScore(person) >= agreedNameMinimum &&
    cellPairs.length === 2 &&
    !!number &&
    id.s === original.s &&
    validNumber.test(id.s) &&
    minimumScore(id) >= minimum &&
    minimumScore(original) >= agreedNameMinimum &&
    status.s === "재학" &&
    minimumScore(status) >= minimum &&
    p.grade.endsWith("학년") &&
    deptScore >= minimum &&
    degreeScore >= minimum &&
    !conflictingProfile &&
    !otherProfileName &&
    readings.every((pass, index) => {
      const ids = studentNumbers(pass);
      const s = compact(pass.text);
      // include_native_heading can prepend a second header to sparse OCR.
      const titles = s.split("학적정보");
      if (
        titles.length > 2 &&
        !(
          index === 2 &&
          titles.length === 3 &&
          titles
            .slice(0, 2)
            .every(
              (t) =>
                t.includes("학사행정") && !/\d{9}|학년|개인정보변경/u.test(t),
            )
        )
      )
        return false;
      const stated = s.match(/학적정보([가-힣]{2,6}?)_?[남여](?![가-힣])/u);
      return (
        ids.length <= 1 &&
        ids.every((n) => n === id.s) &&
        (!stated || stated[1] === name) &&
        !/기본정보|개인정보변경.*개인정보변경|학과[\/／]?전공.*학과[\/／]?전공/u.test(
          s,
        ) &&
        [
          ...s
            .replaceAll(id.s, " ")
            .matchAll(
              /(?<!\d)(\d{1,2}학년)[_:：]?(재학예정|재학|휴학|수료|졸업|제적|자퇴|미재학|초과학기)/gu,
            ),
        ].every(([, grade, state]) => grade === p.grade && state === "재학")
      );
    }) &&
    [readings[1], scan.academicBest].every((pass) => {
      if (!pass || studentNumbers(pass).join() !== id.s) return false;
      const s = compact(pass.text);
      const start = s.indexOf("학적정보");
      const at = s.indexOf(id.s);
      const prefix = s.slice(start + 4, at);
      const tail = s.slice(at + 10);
      const { major, degree } = programFields(tail);
      return (
        /지식기반포털.{0,12}학적[_>》]{1,4}학적정보/u.test(s) &&
        at > start + 4 &&
        at === s.lastIndexOf(id.s) &&
        prefix.length <= 96 &&
        prefix.startsWith(name) &&
        /^_?[남여]/u.test(prefix.slice(name.length)) &&
        !/개인정보변경|학과|전공|계좌|주민등록/u.test(prefix) &&
        tail.match(
          /^[^\d]{0,6}(\d{1,2}학년)[_:：]?재학(?=개인정보변경|[^가-힣])/u,
        )?.[1] === p.grade &&
        /^.{0,30}개인정보변경학과[\/／]전공/u.test(tail) &&
        degree &&
        major &&
        portalDepartment(major.value, department)
      );
    });
  const missing = [];
  if (!change && !basic) missing.push("기본정보 배치");
  if (
    !p.desktop &&
    !scrolledEnrollment &&
    !(
      confirmedCell &&
      basic &&
      change &&
      pages.some(
        (v) =>
          v &&
          /^.{0,12}기본정보.{1,100}개인정보변경.*학과[\/／]전공.+과정[:：]?학사과정/u.test(
            v.s,
          ),
      )
    ) &&
    (title < minimum || (school < minimum && !(basic && change))) &&
    !(
      !graduate &&
      title >= minimum &&
      school >= agreedNameMinimum &&
      change &&
      confirmedCell &&
      cellPairs.length === 2 &&
      person.s === name &&
      minimumScore(person) >= minimum &&
      pages.filter((v) => {
        if (!v) return false;
        const start = v.s.indexOf("기본정보");
        return start >= 0 && score(v, start, 4) >= agreedNameMinimum;
      }).length >= 2
    )
  ) {
    const crop = !graduate && !basic && croppedProfile(name, department, scan);
    if (
      !crop ||
      crop.grade !== p.grade ||
      crop.status !== status.s ||
      crop.id !== id.s ||
      crop.id !== original.s
    )
      missing.push("학사행정·학적정보");
  }
  if (!number) missing.push("학번");
  const nameScore = minimumScore(person);
  const repeatedProfileName =
    consistentProfile &&
    separated === name &&
    person.s === name &&
    nameScore >= agreedNameMinimum &&
    nameScore < minimum &&
    minimumScore(original) >= minimum &&
    status.s === "재학" &&
    basic &&
    change &&
    deptScore >= minimum &&
    degreeScore >= minimum &&
    pages.every((page, i) => {
      if (!page || studentNumbers(readings[i]).join() !== id.s) return false;
      const at = page.s.indexOf(id.s);
      const basicAt = page.s.indexOf("기본정보");
      if (
        basicAt < 0 ||
        at <= basicAt + 4 ||
        at > basicAt + 104 ||
        at !== page.s.lastIndexOf(id.s)
      )
        return false;
      const tail = page.s.slice(at + 10);
      const { major } = programFields(tail);
      const badge = tail.match(
        /^[^\d]{0,5}(\d{1,2}학년)_?재학(?!예정).{0,10}?개인정보변경학과[\/／]?전공/u,
      );
      if (
        !major ||
        !portalDepartment(major.value, department) ||
        badge?.[1] !== p.grade
      )
        return false;
      if (i !== 0) return true;
      // On the original, tolerate only a single low-score substitution
      // after an intact surname. Never correct the ID or invent a name.
      const row = scan.text
        .normalize("NFC")
        .split(/기\s*본\s*정\s*보/u)[1]
        ?.trim()
        .split(/\r?\n/u)[0];
      if (!row) return false;
      const raw = profileRowName(row);
      const diff = [...raw].flatMap((c, j) => (c === name[j] ? [] : [j]));
      return (
        raw.length === name.length &&
        raw[0] === name[0] &&
        (diff.length === 0 ||
          (diff.length === 1 &&
            page.scores[basicAt + 4 + diff[0]] < agreedNameMinimum))
      );
    }) &&
    [p.nameCell, p.nameWide].every(
      (pair) =>
        pair?.length === 2 &&
        pair.every((pass) => {
          const cell = scoredText(pass, 32)?.s;
          return (
            cell &&
            cell.length === name.length &&
            cell.normalize("NFD").slice(1) === name.normalize("NFD").slice(1)
          );
        }),
    );
  if (
    (nameScore < minimum || joinedGender) &&
    !repeatedProfileName &&
    !verifiedRow &&
    !breadcrumbName &&
    !scrolledEnrollment &&
    !confirmedCell &&
    !(
      nameScore >= agreedNameMinimum &&
      number &&
      scan.academicBest &&
      confirmsProfileName(scan.academicBest, name, number.s)
    )
  )
    missing.push("이름");
  if (minimumScore(status) < minimum) missing.push("학적상태");
  if (deptScore < minimum && !corroborated)
    missing.push(
      deptScore < 0 ? "학과 표기" : "학과(" + Math.floor(deptScore) + "점)",
    );
  if (degreeScore < minimum && !enrolledWithClippedCourse)
    missing.push("학사과정");
  return missing.length
    ? issue("KUPID 확인 필요 · " + missing.join(", "))
    : { issue: "", checkNumber: number!.s };
}
