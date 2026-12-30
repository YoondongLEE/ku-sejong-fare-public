// KUPID의 화면 배치에 따라 일반 판독과 전용 판독을 선택한다.
import {
  type Verdict,
  compact,
  issue,
  type Scan,
  minimum,
  agreedNameMinimum,
  scoredText,
} from "./readings.ts";
import { departmentScore, portalDepartment } from "./departments.ts";
import {
  profileRowName,
  conflictingGraduateStatus,
  programFields,
} from "./profile.ts";
import { gradeRecord } from "./gradeRecord.ts";
import {
  croppedProfile,
  scrollRecord,
  confirmsNoisyProfile,
  clippedDesktopProfile,
} from "./layouts.ts";

// 화면 구조에 맞는 판독 근거로 학적 정보의 일치 여부를 확인한다.
export function academicRecord(
  name: string,
  department: string,
  scan: Scan,
  graduate: boolean,
): Verdict {
  const readings = [scan, ...scan.variants!];
  if (scan.academicBest !== undefined) readings.push(scan.academicBest);
  const monitor = scan.portal?.desktop && scan.portal.monitor;
  if (monitor) readings.push(monitor);
  if (readings.some((r) => !r || typeof r.text !== "string"))
    return issue("학적정보 판독 정보 확인 필요");
  const names = [-1, -1],
    numbers = new Set<string>(),
    statuses = new Set<string>();
  const fields = {
    학사행정: -1,
    학적정보: -1,
    기본정보: -1,
    학번: -1,
    학적상태: -1,
    학과: -1,
    학사과정: -1,
  };
  // 졸업생 서류를 받던 때의 판독 경로가 남아 있다. 현재 이메일 가입과는 별개다.
  // 졸업일 등 다른 항목에도 ‘졸업’이 나타나므로 학년·학기 옆 상태와 함께 읽는다.
  const statusLabel = /^(학사학위취득유예|졸업유예|초과학기|재학|휴학|수료)$/;
  const portal = scan.portal;
  const byGrade =
    portal &&
    (graduate ||
      typeof portal.grade !== "string" ||
      portal.grade.endsWith("학년") ||
      portal.desktop ||
      !readings.some((r) => compact(r.text).includes("기본정보")) ||
      !readings.some((r) =>
        /학사행정|KUPID|ams\.korea\.ac\.kr/i.test(compact(r.text)),
      ));
  let nameConflict = false;
  let enrolledWithClippedCourse = false;
  for (const [passIndex, pass] of readings.entries()) {
    const parsed = scoredText(pass);
    if (!parsed) return issue("학적정보 판독 정보 확인 필요");
    const { s, scores } = parsed;
    if (/대학원|석사|박사|석[·ㆍ.]?박|수료후연구/.test(s))
      return issue("대학원 과정 · 학부생만 신청 가능");
    if (/예시|견본|샘플|증명서|사용자정보/.test(s))
      return issue("KUPID 학적정보 재제출 필요");
    // Only the badge next to the grade/semester indicates current status.
    // Do not infer it from the history table or graduation dates.
    if (graduate && conflictingGraduateStatus(s))
      return issue("KUPID 졸업 상태 불일치");
    if (
      !graduate &&
      /\d학[년기][:：]?(?:제적|자퇴|미재학|졸업(?!유예)|학위수여|수료예정|재학예정|휴학예정)/u.test(
        s,
      )
    )
      return issue("학부 학적 상태 확인 필요 · 학년 옆 상태");
    if (byGrade) {
      // Spatial OCR requires exactly one badge, name, number and department
      // block. A second rendering of the same heading is not a second user.
      const ids = new Set(
        [...s.matchAll(/(?:^|\D)((?:19|20)\d{8})(?=\d{1,2}학[년기])/g)].map(
          (m) => m[1],
        ),
      );
      if (ids.size > 1) return issue("학번 판독 결과 불일치 · 복수 학번 감지");
      continue;
    }
    const score = (index: number, length: number) =>
      scores.slice(index, index + length).reduce((a, b) => a + b, 0) / length;

    // 같은 항목을 여러 번 읽었을 때 가장 신뢰할 수 있는 점수를 남긴다.
    function mark(key: keyof typeof fields, index: number, length: number) {
      fields[key] = Math.max(
        fields[key],
        key === "학과"
          ? departmentScore(
              s.slice(index, index + length),
              scores.slice(index, index + length),
            )
          : score(index, length),
      );
    }
    const basic = s.indexOf("기본정보");
    if (basic < 0) continue;
    if (s.indexOf("기본정보", basic + 4) >= 0)
      return issue("학적정보 중복 확인 필요");
    const heading = s.slice(0, basic);
    const school = heading.match(/학사행정|KUPID|ams\.korea\.ac\.kr/i);
    if (school) mark("학사행정", school.index!, school[0].length);
    const title = heading.indexOf("학적정보");
    if (title >= 0) mark("학적정보", title, 4);
    mark("기본정보", basic, 4);
    let offset = 0;
    let idEnd = -1;
    // Some mobile layouts place the heading and the first value in one OCR row.
    // Preserve character offsets for the confidence scores.
    const rows = pass.text
      .normalize("NFC")
      .replace(/기\s*본\s*정\s*보/u, "$&\n");
    for (const row of rows.split("\n")) {
      const line = compact(row);
      const start = offset;
      offset += line.length;
      if (
        start < basic + 4 ||
        start > basic + 150 ||
        /학과[\/／]?전공/.test(s.slice(basic, start))
      )
        continue;
      const id = line.match(
        /^(?:학번[:：]?)?((?:19|20)\d{8})(?=$|\d{1,2}학[기년])/,
      );
      if (id) {
        numbers.add(id[1]);
        const index = start + id[0].length - 10;
        mark("학번", index, 10);
        idEnd = index + 10;
      }
      // On mobile the semester badge can be split into several noisy lines.
      // A separate status row must still be in the same ID's status area.
      if (
        idEnd >= 0 &&
        start >= idEnd &&
        start - idEnd <= 16 &&
        !graduate &&
        statusLabel.test(line) &&
        !/개인정보|학과|전공|과정/.test(s.slice(idEnd, start))
      ) {
        statuses.add(line);
        mark("학적상태", start, line.length);
      }
      if (idEnd >= 0 || start > basic + 20) continue;
      // A stray photo edge must not hide an explicit different name on
      // the original while a resampled, weaker spelling wins by itself.
      if (!graduate && !portal && passIndex === 0 && start === basic + 4) {
        const original = row
          .trim()
          .match(
            /^[^\p{L}\p{N}\s]\s+([가-힣](?:[ \t]*[가-힣]){1,5})\s+_?\s*[남여]$/u,
          );
        if (original) {
          const printed = compact(original[1]);
          if (
            printed !== name &&
            scores
              .slice(start + 1, start + 1 + printed.length)
              .every((x) => x >= agreedNameMinimum)
          )
            nameConflict = true;
        }
      }
      const full = line === name ? line : profileRowName(row);
      if (full === name) {
        const model = passIndex === 3 ? 1 : 0;
        names[model] = Math.max(names[model], score(start, name.length));
      } else if (
        line.length === name.length + 1 &&
        line.startsWith(name) &&
        /[남여]$/u.test(line)
      ) {
        // A fused suffix alone cannot distinguish a gender from a last
        // syllable. Require a separate, complete name in another reading.
        continue;
      } else if (
        /^[가-힣]{2,6}$/.test(full) &&
        start === basic + 4 &&
        score(start, full.length) >= agreedNameMinimum
      )
        nameConflict = true;
    }
    if (idEnd < 0) continue;
    const body = s.slice(idEnd);
    const state = graduate
      ? body.match(
          /^\d{1,2}학[년기][:：]?(졸업)(?=개인정보변경|학과[\/／]?전공|$|[^가-힣])/u,
        )
      : body.match(
          /^(?:[^가-힣]{0,6}학[기년])?[^가-힣]{0,4}(학사학위취득유예|졸업유예|초과학기|재학|휴학|수료)(?=개인정보|학과|$|[^가-힣])/,
        );
    if (state) {
      statuses.add(state[1]);
      mark(
        "학적상태",
        idEnd + state[0].length - state[1].length,
        state[1].length,
      );
    }
    const { major, degree, clipped } = programFields(body);
    if (degree) mark("학사과정", idEnd + degree.start, degree.value.length);
    if (!major?.value) continue;
    const value = major.value;
    const valueStart = idEnd + major.start;
    const part = portalDepartment(value, department);
    if (
      clipped &&
      part &&
      state?.[1] === "재학" &&
      /^\d{1,2}학[년기][:：]?재학$/u.test(state[0]) &&
      score(idEnd + state[0].length - 2, 2) >= minimum
    )
      enrolledWithClippedCourse = true;
    if (part) mark("학과", valueStart + value.indexOf(part), part.length);
  }
  if (byGrade) return gradeRecord(name, department, scan, readings, graduate);
  if (numbers.size > 1)
    return issue("학번 판독 결과 불일치 · 학번 줄 확인 필요");
  if (statuses.size > 1) return issue("학적 상태 불일치");
  if (
    !graduate &&
    !portal &&
    !nameConflict &&
    !numbers.size &&
    fields.학과 < 0
  ) {
    const id = clippedDesktopProfile(name, readings);
    if (id)
      return {
        issue: "KUPID 확인 필요 · 오른쪽 학과명이 잘렸습니다",
        checkNumber: id,
      };
  }
  if (!graduate && !portal && scan.scroll && !nameConflict) {
    const retry = scrollRecord(name, department, scan);
    if (
      retry &&
      (!numbers.size || numbers.has(retry.checkNumber)) &&
      (!statuses.size || statuses.has("재학"))
    )
      return retry;
  }
  if (fields.기본정보 < 0) {
    const crop = !graduate && croppedProfile(name, department, scan);
    if (crop) return { issue: "", checkNumber: crop.id };
    return issue("KUPID 확인 필요 · 기본정보 배치 판독 실패");
  }
  const missing = Object.entries(fields)
    .filter(
      ([key, v]) =>
        v < minimum && !(key === "학사과정" && enrolledWithClippedCourse),
    )
    .map(([k]) => k);
  const best = Math.max(...names);
  if (
    nameConflict &&
    !graduate &&
    !portal &&
    !missing.length &&
    numbers.size === 1 &&
    statuses.size === 1 &&
    statuses.has("재학") &&
    confirmsNoisyProfile(readings, name, department, [...numbers][0])
  )
    return { issue: "", checkNumber: [...numbers][0] };
  if (nameConflict) missing.push("성명 불일치");
  else if (best < minimum && !names.every((v) => v >= agreedNameMinimum))
    missing.push(best < 0 ? "이름" : "이름(" + Math.floor(best) + "점)");
  const reason = missing.length
    ? "KUPID 확인 필요 · " + missing.join(", ")
    : "";
  return fields.학번 >= minimum &&
    fields.학적정보 >= minimum &&
    (fields.학사과정 >= minimum || enrolledWithClippedCourse)
    ? { issue: reason, checkNumber: [...numbers][0] }
    : issue(reason);
}
