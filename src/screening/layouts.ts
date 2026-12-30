// 잘린 화면과 긴 캡처의 판독을 구분한다. 서로 다른 모델의 부분 문자열을 조합하지 않는다.
import {
  compact,
  type Reading,
  type Scan,
  minimum,
  agreedNameMinimum,
  scoredText,
} from "./readings.ts";
import {
  departmentKey,
  departmentScore,
  portalDepartment,
} from "./departments.ts";
import {
  studentNumbers,
  profileRowName,
  confirmsProfileName,
  programFields,
} from "./profile.ts";

// A mobile crop can start with the profile itself. Without the headings,
// require two complete page reads, never a patchwork of unrelated fields.

// 일부가 잘린 화면에 인적 사항을 확인할 근거가 남아 있는지 검사한다.
export function croppedProfile(name: string, department: string, scan: Scan) {
  if (
    !scan.academicBest ||
    scan.portal?.desktop ||
    !/^[가-힣]{2,6}$/u.test(name)
  )
    return;

  // 인물 정보가 같은 블록에 속하는지 확인한다.
  function profile(pass: Reading) {
    const page = scoredText(pass);
    if (!page) return;
    const { s, scores } = page;
    const rows = pass.text.normalize("NFC").trim().split(/\r?\n/u);
    // The second model can read the separate gender cell as 님. Never
    // strip an attached syllable or accept this reading on its own.
    const first = rows[0].replace(
      /\s+(?:[^\p{L}\p{N}\s]\s*)?[남여님]\s*$/u,
      "",
    );
    if (compact(first) !== name) return;
    const at = rows.findIndex((row) => /^(19|20)\d{8}$/.test(compact(row)));
    if (at < 1 || at > 3) return;
    const start = compact(rows.slice(0, at).join("")).length;
    if (start > 64) return;
    const id = compact(rows[at]);
    const tail = s.slice(start + 10);
    const badge = tail.match(
      /^([1-9]\d?학[년기])[_:：]?(재학|휴학|수료|초과학기|졸업유예|학사학위취득유예)[^\p{L}\p{N}]{0,6}개인정보변경학과[\/／]?전공/u,
    );
    const { major, degree } = programFields(tail);
    if (
      !badge ||
      !degree ||
      !major ||
      !portalDepartment(major.value, department)
    )
      return;
    const offset = start + 10;
    const confidence = (i: number, n: number) =>
      scores.slice(i, i + n).reduce((a, b) => a + b, 0) / n;
    if (
      confidence(0, name.length) < agreedNameMinimum ||
      confidence(offset + degree.start, degree.value.length) < minimum ||
      departmentScore(
        major.value,
        scores.slice(
          offset + major.start,
          offset + major.start + major.value.length,
        ),
      ) < minimum
    )
      return;
    return {
      id,
      idScore: Math.min(...scores.slice(start, offset)),
      separateSuffix: /\s님$/u.test(rows[0].trim()),
      nameScore: confidence(0, name.length),
      statusScore: confidence(
        offset + badge[0].indexOf(badge[2]),
        badge[2].length,
      ),
      grade: badge[1],
      status: badge[2],
      major: departmentKey(major.value),
      degree: degree.value,
    };
  }
  const a = profile(scan);
  const b = profile(scan.academicBest);
  if (
    !a ||
    !b ||
    a.id !== b.id ||
    (a.separateSuffix && b.separateSuffix) ||
    // A weaker second reading needs strong agreement on both the name
    // and status. All ten digits are still checked against the application.
    Math.min(a.idScore, b.idScore) < 50 ||
    (Math.min(a.idScore, b.idScore) < 70 &&
      Math.min(a.nameScore, b.nameScore, a.statusScore, b.statusScore) <
        minimum) ||
    Math.max(a.idScore, b.idScore) < 80 ||
    Math.max(a.statusScore, b.statusScore) < minimum ||
    a.grade !== b.grade ||
    a.status !== b.status ||
    a.major !== b.major ||
    a.degree !== b.degree
  )
    return;
  for (const pass of [scan, ...scan.variants!, scan.academicBest]) {
    const text = compact(pass.text);
    const ids = studentNumbers(pass);
    if (
      ids.length > 1 ||
      ids.some((id) => id !== a.id) ||
      /기본정보|학적정보|개인정보변경.*개인정보변경|학과[\/／]?전공.*학과[\/／]?전공/u.test(
        text,
      )
    )
      return;
    for (const m of text.matchAll(
      /\d학[년기][_:：]?(재학|휴학|수료|초과학기|졸업유예|학사학위취득유예)/gu,
    ))
      if (m[1] !== a.status) return;
  }
  return a;
}

// The portal places an unlabelled name and student number between 기본정보
// and the semester. Keep line boundaries to distinguish the next semester digit.
// A scrolling capture may have been downscaled to only a few hundred
// pixels across. Require three complete, agreeing profile blocks at
// different scales. Never assemble a profile from partial readings.

// 길게 캡처된 학적 화면에서 같은 학생의 정보만 대조한다.
export function scrollRecord(name: string, department: string, scan: Scan) {
  if (
    !Array.isArray(scan.scroll) ||
    scan.scroll.length !== 3 ||
    !/^[가-힣]{2,6}$/u.test(name)
  )
    return;
  let number = "",
    grade = "",
    strong = 0,
    heading = false,
    badge = false;
  for (const pass of scan.scroll) {
    const v = scoredText(pass);
    if (!v) return;
    const { s, scores } = v;
    const [id, ...others] = studentNumbers(pass);
    if (
      !id ||
      others.length ||
      (number && number !== id) ||
      !confirmsProfileName(pass, name, id) ||
      /대학원|석사|박사|제적|자퇴|미재학|예시|샘플|견본|증명서|사용자정보/u.test(
        s,
      )
    )
      return;
    number = id;
    const basic = s.indexOf("기본정보"),
      at = s.indexOf(id);
    const title = s.indexOf("학적정보");
    if (
      title < 0 ||
      title > basic ||
      at <= basic ||
      at > basic + 100 ||
      at !== s.lastIndexOf(id)
    )
      return;
    const tail = s.slice(at + 10);
    const state = tail.match(
      /^.{0,6}?(\d{1,2}학년재학)[^가-힣]{0,5}개인정보변경학과[\/／]?전공/u,
    );
    // Keep the line boundary after the course. Text from a clipped
    // following label must not be treated as part of the degree.
    const courseRow = pass.text
      .split(/\r?\n/u)
      .map(compact)
      .find((row) => row === "학사과정" || row === "학부학사과정");
    if (!courseRow || !tail.includes(courseRow)) return;
    const { major, degree } = programFields(
      tail.slice(0, tail.indexOf(courseRow) + courseRow.length),
    );
    if (
      !state ||
      (grade && grade !== state[1]) ||
      !major ||
      !degree ||
      !portalDepartment(major.value, department)
    )
      return;
    grade = state[1];
    const score = (start: number, size: number) =>
      scores.slice(start, start + size).reduce((a, b) => a + b, 0) / size;
    const header = s
      .slice(0, title)
      .match(/학사행정|KUPID|ams\.korea\.ac\.kr/i);
    if (
      header &&
      score(header.index!, header[0].length) >= minimum &&
      score(title, 4) >= minimum &&
      score(basic, 4) >= minimum
    )
      heading = true;
    if (
      score(at + 10 + tail.indexOf(grade) + grade.length - 2, 2) >=
      agreedNameMinimum
    )
      badge = true;
    if (
      score(at, 10) >= minimum &&
      score(basic + 4, name.length) >= minimum &&
      score(at + 10 + major.start, major.value.length) >= minimum &&
      score(at + 10 + degree.start, degree.value.length) >= minimum
    )
      strong++;
  }
  if (strong < 2 || !heading || !badge) return;
  return { issue: "", checkNumber: number };
}

// A portrait edge may appear as punctuation before the real name. Some
// resampled rows lose Hangul final consonants. Only the unscaled page can
// supply the exact name here. Never derive a name from partial readings.

// 불명확한 인적 사항을 다른 판독 결과로 확인한다.
export function confirmsNoisyProfile(
  readings: Reading[],
  name: string,
  department: string,
  id: string,
) {
  if (readings.length !== 4 || !/^[가-힣]{3,6}$/u.test(name)) return false;
  const base = (text: string) =>
    text.normalize("NFD").replace(/[\u11a8-\u11c2]/gu, "");
  let grade = "",
    program = "";
  for (const [i, pass] of readings.entries()) {
    const v = scoredText(pass);
    if (!v || studentNumbers(pass).join() !== id) return false;
    const { s, scores } = v;
    const at = s.indexOf(id),
      basic = s.indexOf("기본정보");
    if (
      basic < 0 ||
      s.indexOf("학적정보") < 0 ||
      s.indexOf("학적정보") >= basic ||
      at !== s.lastIndexOf(id) ||
      at <= basic + 4 ||
      at > basic + 100 ||
      /개인정보변경.*개인정보변경|학과[\/／]?전공.*학과[\/／]?전공/u.test(s)
    )
      return false;
    const tail = s.slice(at + 10);
    const badge = tail.match(
      /^.{0,8}?(\d{1,2}학년)재학.{0,10}?개인정보변경학과[\/／]?전공/u,
    );
    const course = pass.text
      .split(/\r?\n/u)
      .map(compact)
      .find((row) => row === "학사과정");
    if (!course || !tail.includes(course)) return false;
    const { major, degree } = programFields(
      tail.slice(0, tail.indexOf(course) + course.length),
    );
    if (
      !badge ||
      /학년(?:휴학|수료|제적|미재학|졸업|자퇴|재학예정)/u.test(tail) ||
      (grade && grade !== badge[1]) ||
      !major ||
      !degree ||
      !portalDepartment(major.value, department) ||
      (program && program !== major.value)
    )
      return false;
    grade = badge[1];
    program = major.value;
    const row = pass.text
      .normalize("NFC")
      .split(/기\s*본\s*정\s*보/u)[1]
      .trim()
      .split(/\r?\n/u)[0];
    const clean = row.replace(/^[^\p{L}\p{N}\s]\s+/u, "");
    const offset = basic + 4 + (clean === row ? 0 : 1);
    const letters = scores.slice(offset, offset + name.length);
    if (!i) {
      if (
        profileRowName(clean) !== name ||
        letters.some((x) => x < agreedNameMinimum) ||
        scores.slice(at, at + 10).some((x) => x < minimum) ||
        !tail.startsWith(grade + "재학")
      )
        return false;
    } else {
      // Only tolerate a weak, similarly shaped row. A clean alternate
      // full name or a different initial/vowel in any pass blocks recovery.
      const candidate = compact(clean);
      const value = candidate.slice(0, name.length);
      if (
        base(value) !== base(name) ||
        (value !== name && letters.every((x) => x >= agreedNameMinimum)) ||
        (candidate.length !== name.length &&
          !/\s+[남여나]$/u.test(clean.trim())) ||
        candidate.length > name.length + 1
      )
        return false;
    }
  }
  return true;
}

// The left edge of the PC view can show the profile and only the labels
// of the next column. Never read a label, history or application as a major.

// 가로가 잘린 PC 화면에서 확인 가능한 범위를 구분한다.
export function clippedDesktopProfile(name: string, readings: Reading[]) {
  if (readings.length !== 4 || !/^[가-힣]{2,6}$/u.test(name)) return;
  const [id] = studentNumbers(readings[2]);
  if (!id) return;
  let grade = "";
  let strongIds = 0;
  for (const [i, pass] of readings.entries()) {
    const page = scoredText(pass);
    if (!page || studentNumbers(pass).join() !== id) return;
    const { s, scores } = page;
    const at = s.indexOf(id);
    const basic = s.indexOf("기본정보");
    if (
      basic < 0 ||
      !/학사[-–]학적정보.{0,45}학적정보$/u.test(s.slice(0, basic)) ||
      at <= basic + 4 ||
      at > basic + 90 ||
      at !== s.lastIndexOf(id) ||
      /학위|과정|미재학|재학예정|제적|자퇴|졸업|수료|휴학(?!연한)/u.test(s)
    )
      return;
    const row = s.slice(basic + 4, at).match(/^([가-힣]{2,7})학과[\/／]전공/u);
    if (!row || !/학\s*과\s*[\/／]\s*전\s*공[ \t]*\r?\n/u.test(pass.text))
      return;
    const exact =
      row[1] === name ||
      (row[1].slice(0, -1) === name && /[남여]$/u.test(row[1]));
    const nameScores = scores.slice(basic + 4, basic + 4 + name.length);
    if (
      !exact &&
      (i === 0 || i === 2 || nameScores.some((v) => v >= agreedNameMinimum))
    )
      return;
    const tail = s.slice(at + 10);
    const badge = tail.match(/^주민등록[^\d]{0,5}([1-9]학년)재학(?!예정)/u);
    if (!badge || (grade && badge[1] !== grade)) return;
    grade = badge[1];
    const idScore = Math.min(...scores.slice(at, at + 10));
    if (idScore < agreedNameMinimum) return;
    if (idScore >= minimum) strongIds++;
    if (
      i === 2 &&
      (row[1] !== name ||
        nameScores.some((v) => v < minimum) ||
        idScore < minimum ||
        !tail.startsWith(badge[0] + "은행명개인정보변경") ||
        scores
          .slice(at + 10 + badge[0].length - 5, at + 10 + badge[0].length)
          .some((v) => v < minimum))
    )
      return;
  }
  return strongIds >= 3 ? id : undefined;
}
