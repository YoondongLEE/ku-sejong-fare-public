// 판독된 이름과 원본의 보조 근거를 대조한다.
import {
  type GradeFields,
  type ScoredField,
  validNumber,
  minimumScore,
} from "./gradeFields.ts";
import {
  type Reading,
  compact,
  issue,
  minimum,
  agreedNameMinimum,
  scoredText,
} from "./readings.ts";
import {
  studentNumbers,
  profileRowName,
  lostFinals,
  confirmsProfileName,
  programFields,
  separatedProfileName,
} from "./profile.ts";
import { portalDepartment } from "./departments.ts";

// 스크롤로 기본정보 제목이 사라진 경우 학적정보 아래의 행과 같은 학번의 배지를 함께 확인한다.
function matchesScrolledName(
  fields: GradeFields,
  department: string,
  cellPairs: (Reading[] | undefined)[],
) {
  const {
    scan,
    readings,
    pages,
    person,
    status,
    id,
    original,
    name,
    graduate,
  } = fields;
  const p = scan.portal!;
  const cellPair = cellPairs.length > 0;
  // On scrolled pages a detached gender marker is sometimes read as 님.
  // Require the full name on both page models and both pairs of native crops.
  const repeatedBreadcrumb =
    !graduate &&
    !p.desktop &&
    person.s === name &&
    minimumScore(person) >= agreedNameMinimum &&
    minimumScore(id) >= minimum &&
    id.s === original.s &&
    minimumScore(original) >= agreedNameMinimum &&
    cellPair &&
    [p.nameCell, p.nameWide].every(
      (pair) =>
        pair?.length === 2 &&
        pair.every((pass) => {
          const cell = scoredText(pass, 32);
          return (
            cell?.s === name &&
            cell.scores.reduce((a, b) => a + b, 0) / name.length >=
              agreedNameMinimum
          );
        }),
    ) &&
    !!scan.academicBest &&
    readings.every((pass) => {
      const parts = pass.text.normalize("NFC").split(/학\s*적\s*정\s*보/u);
      if (parts.length !== 2) return false;
      const row = parts[1].trim().split(/\r?\n/u)[0];
      return (
        compact(row.replace(/\s+_?\s*[남여님]$/u, "")) === name &&
        studentNumbers(pass).join() === id.s
      );
    });
  // Scrolled mobile pages can keep the 학적정보 breadcrumb but lose 기본정보.
  // Recover a weak name row only with two full reads and a matching cell pair.
  return (
    !graduate &&
    !p.desktop &&
    minimumScore(person) < minimum &&
    validNumber.test(id.s) &&
    minimumScore(id) >= minimum &&
    minimumScore(status) >= minimum &&
    (repeatedBreadcrumb ||
      cellPairs.some((pair) =>
        pair!.every((pass) => minimumScore(scoredText(pass, 32)!) >= minimum),
      )) &&
    pages.every((page, index) => {
      if (
        !page ||
        /기본정보|학적정보.*학적정보|개인정보변경.*개인정보변경|학과[\/／]?전공.*학과[\/／]?전공/u.test(
          page.s,
        )
      )
        return false;
      const row = readings[index].text
        .normalize("NFC")
        .match(/학\s*적\s*정\s*보\s*\n([^\n]+)/u)?.[1];
      const stated = row
        ?.trim()
        .match(/^([가-힣](?:[ \t]*[가-힣]){1,5}?)\s+_?\s*[남여]$/u);
      if (stated && compact(stated[1]) !== name) return false;
      const ids = studentNumbers(readings[index]);
      return ids.length <= 1 && ids.every((n) => n === id.s);
    }) &&
    [scan, scan.academicBest].every((pass) => {
      if (
        !pass ||
        (!repeatedBreadcrumb &&
          !confirmsProfileName(pass, name, id.s, /학\s*적\s*정\s*보/u))
      )
        return false;
      const s = compact(pass.text);
      if (repeatedBreadcrumb) {
        const distance = s.indexOf(id.s) - s.indexOf("학적정보");
        if (
          distance < 4 + name.length ||
          distance > 100 ||
          s.indexOf(id.s) !== s.lastIndexOf(id.s)
        )
          return false;
      }
      const tail = s.slice(s.indexOf(id.s) + 10);
      const badgeText = repeatedBreadcrumb
        ? (pass.text.split(id.s)[1] ?? "")
            .trim()
            .split(/\r?\n/u)
            .slice(0, 2)
            .map(compact)
            .join(" ")
        : tail;
      const badge = badgeText.match(
        /^[^\d]{0,4}(\d{1,2}학[년기])[_:：]?(재학|휴학|수료|초과학기|졸업유예|학사학위취득유예)(?=개인정보변경|[^가-힣])/u,
      );
      const { major, degree } = programFields(tail);
      return (
        badge?.[1] === p.grade &&
        badge[2] === status.s &&
        /^.{0,25}개인정보변경학과[\/／]?전공/u.test(tail) &&
        degree &&
        major &&
        portalDepartment(major.value, department)
      );
    })
  );
}

// 이름 칸과 전체 페이지를 대조한다. 화면을 잘라 낸 횟수만으로 독립적인 증거가 늘지는 않는다.
export function reviewGradeName(
  fields: GradeFields,
  number: ScoredField | undefined,
  department: string,
) {
  const {
    scan,
    readings,
    pages,
    person,
    status,
    id,
    original,
    name,
    graduate,
  } = fields;
  const p = scan.portal!;
  const joinedGender =
    person.s.length === name.length + 1 &&
    person.s.startsWith(name) &&
    /[남여]$/u.test(person.s);
  // Use the native-resolution cell only with a matching complete name
  // in the same profile block above this exact ID. Ignore photo noise.
  const cellPairs = [p.nameCell, p.nameWide].filter(
    (pair) =>
      Array.isArray(pair) &&
      pair.length === 2 &&
      pair.every((pass) => {
        const c = scoredText(pass, 32);
        return (
          c?.s === name &&
          c.scores.reduce((a, b) => a + b, 0) / name.length >= minimum
        );
      }),
  );
  const cellPair = cellPairs.length > 0;
  let profileNumber = false,
    conflictingProfile = false,
    otherProfileName = false;
  const matchingPages = pages.map((v) => {
    if (!v || !number) return false;
    const start = v.s.indexOf("기본정보");
    const end = v.s.indexOf(number.s);
    if (
      start < 0 ||
      end <= start + 4 ||
      end > start + 100 ||
      end !== v.s.lastIndexOf(number.s)
    )
      return false;
    const prefix = v.s.slice(start + 4, end);
    profileNumber = true;
    const first = prefix.match(/^([가-힣]{2,6})(?=[A-Za-z]|$)/u)?.[1];
    if (
      first &&
      first !== name &&
      !(first.startsWith(name) && /^[남여]$/u.test(first.slice(name.length))) &&
      v.scores
        .slice(start + 4, start + 4 + first.length)
        .every((x) => x >= minimum)
    )
      otherProfileName = true;
    const explicit = prefix.match(/^([가-힣]{2,6}?)[남여](?:[A-Za-z]|$)/u)?.[1];
    if (
      explicit &&
      explicit !== name &&
      v.scores
        .slice(start + 4, start + 4 + explicit.length)
        .every((x) => x >= minimum)
    )
      conflictingProfile = true;
    const pos = prefix.indexOf(name);
    if (
      pos < 0 ||
      pos > 24 ||
      /[가-힣]$/u.test(prefix.slice(0, pos)) ||
      /^[가-힣]/u.test(
        prefix.slice(pos + name.length).replace(/^[남여](?![가-힣])/u, ""),
      )
    )
      return false;
    return v.scores
      .slice(start + 4 + pos, start + 4 + pos + name.length)
      .every((x) => x >= agreedNameMinimum);
  });
  const dualPage =
    scan.academicBest &&
    matchingPages[3] &&
    matchingPages.slice(0, 3).some(Boolean);
  const separated =
    !graduate && !p.desktop && number
      ? separatedProfileName(scan, number.s)
      : undefined;
  // Identical crops are correlated evidence. They cannot override an
  // explicit different name confirmed by both full-page models.
  if (separated && person.s === separated && name !== separated)
    return issue("KUPID 확인 필요 · 성명 불일치 · 기본정보 이름 줄");
  const confirmedCell =
    !p.desktop &&
    !!number &&
    /^[가-힣]{2,6}$/u.test(name) &&
    ((cellPairs.length === 2 && profileNumber && !conflictingProfile) ||
      (cellPair && matchingPages.some(Boolean)) ||
      (dualPage &&
        [p.nameCell, p.nameWide].some((pair) =>
          pair?.some((pass) => {
            const cell = scoredText(pass, 32);
            return cell?.s === name && minimumScore(cell) >= agreedNameMinimum;
          }),
        )));
  // A sparse OCR row may substitute multiple syllables. In that case
  // require both models on both crops and on the full profile above the
  // same student number. Never accept a prefix or resolve conflicting names.
  const repeatedName =
    !p.desktop &&
    cellPairs.length === 2 &&
    dualPage &&
    !conflictingProfile &&
    id.s === original.s &&
    minimumScore(id) >= minimum;
  // Mobile OCR sometimes reads the gender as 님 or joins it to the name.
  // Require the complete first row next to the same number on the page.
  // A weak sparse row can be outvoted by an exact pair and the full page.
  // A strong conflicting row needs four exact cells and two page models.
  const consistentProfile =
    !graduate &&
    !p.desktop &&
    !!number &&
    id.s === original.s &&
    minimumScore(id) >= minimum &&
    minimumScore(status) >= minimum &&
    !conflictingProfile &&
    !otherProfileName &&
    profileNumber &&
    readings.every((pass) => {
      const ids = studentNumbers(pass);
      return ids.length <= 1 && ids.every((n) => n === id.s);
    });
  // Do not let a single weak layout reading veto four exact cell reads
  // and the full name on three pages. Check the same ID and badge on
  // every pass, including the sparse one, before using this fallback.
  const confirmedByPages =
    consistentProfile &&
    status.s === "재학" &&
    !!scan.academicBest &&
    minimumScore(person) < minimum &&
    lostFinals(person.s, name) &&
    [p.nameCell, p.nameWide].every(
      (pair) =>
        pair?.length === 2 &&
        pair.every((pass) => {
          const cell = scoredText(pass, 32);
          return cell?.s === name && minimumScore(cell) >= agreedNameMinimum;
        }),
    ) &&
    pages.every((page, i) => {
      if (!page || studentNumbers(readings[i]).join() !== id.s) return false;
      const at = page.s.indexOf(id.s);
      const basic = page.s.indexOf("기본정보");
      if (
        basic < 0 ||
        at <= basic + 4 ||
        at > basic + 104 ||
        at !== page.s.lastIndexOf(id.s)
      )
        return false;
      const tail = page.s.slice(at + 10);
      const badge = tail.match(
        /^[^\d]{0,5}(\d{1,2}학년)_?재학(?!예정).{0,10}?개인정보변경/u,
      );
      // Only the sparse pass may lose the first glyph of the 과정 label.
      // Recover its field boundary, never a missing degree or major.
      const { major } = programFields(
        i === 2 ? tail.replace(/[^가-힣\d]정(?=학사과정)/u, "과정") : tail,
      );
      return (
        badge?.[1] === p.grade &&
        major &&
        portalDepartment(major.value, department) &&
        (i === 2 ||
          (confirmsProfileName(readings[i], name, id.s) &&
            page.scores.slice(at, at + 10).every((x) => x >= minimum)))
      );
    });
  // A tight name crop may include the adjacent gender column. Require a
  // real token boundary in both cell models and in the profile itself.
  // Never trim an attached syllable from the applicant's name.
  const splitGender =
    consistentProfile &&
    joinedGender &&
    /^[가-힣]{2,6}$/u.test(name) &&
    minimumScore(person) >= agreedNameMinimum &&
    minimumScore(original) >= minimum &&
    status.s === "재학" &&
    !!scan.academicBest &&
    p.nameCell?.length === 2 &&
    p.nameCell.every((pass) => {
      const cell = scoredText(pass, 32);
      return cell?.s === person.s && profileRowName(pass.text) === name;
    }) &&
    readings.every((pass, i) => {
      const parts = pass.text.normalize("NFC").split(/기\s*본\s*정\s*보/u);
      if (parts.length !== 2) return false;
      const [row, ...rest] = parts[1].trim().split(/\r?\n/u);
      // A digit from photo noise may share the ID line. Keep token boundaries.
      const ids = rest
        .slice(0, 4)
        .join(" ")
        .split(/\s+/u)
        .filter((t) => validNumber.test(t));
      const start = compact(parts[0]).length + 4;
      const page = pages[i]!;
      return (
        compact(row) === person.s &&
        profileRowName(row) === name &&
        ids.join() === id.s &&
        page.s.indexOf(id.s) > start &&
        page.s.indexOf(id.s) === page.s.lastIndexOf(id.s) &&
        page.scores
          .slice(start, start + name.length)
          .reduce((a, b) => a + b, 0) /
          name.length >=
          agreedNameMinimum
      );
    });
  const verifiedRow =
    consistentProfile &&
    (splitGender ||
      (joinedGender &&
        [p.nameCell, p.nameWide].every(
          (pair) =>
            pair?.length === 2 &&
            pair.every(
              (pass) => compact(pass.text) === name + "_" + person.s.slice(-1),
            ),
        ) &&
        confirmsProfileName(scan, name, id.s)) ||
      (person.s.length === name.length &&
        confirmedCell &&
        cellPairs.some((pair) =>
          pair!.every((pass) => minimumScore(scoredText(pass, 32)!) >= minimum),
        ) &&
        (confirmedByPages ||
          (minimumScore(person) < agreedNameMinimum &&
            confirmsProfileName(scan, name, id.s) &&
            matchingPages[0] &&
            minimumScore(original) >= minimum) ||
          (cellPairs.length === 2 &&
            minimumScore(original) >= minimum &&
            [scan, scan.academicBest].every((pass) => {
              if (!pass) return false;
              const parts = pass.text
                .normalize("NFC")
                .split(/기\s*본\s*정\s*보/u);
              if (parts.length !== 2) return false;
              const [first, ...rows] = parts[1].trim().split(/\r?\n/u);
              return (
                compact(first.replace(/\s+(?:[남여]|님)$/u, "")) === name &&
                rows.slice(0, 4).some((row) => compact(row) === id.s)
              );
            })))));
  // Sparse layout OCR can confidently merge syllables beside a mask.
  // Ignore that short row's score only when both models read the complete
  // name on both crops and the two ID readings agree with the profile.
  const recoveredShortRow =
    !graduate &&
    confirmedCell &&
    cellPairs.length === 2 &&
    profileNumber &&
    !conflictingProfile &&
    !otherProfileName &&
    /^[가-힣]{2,5}$/u.test(person.s) &&
    person.s.length < name.length &&
    id.s === original.s &&
    !!number &&
    cellPairs.every((pair) =>
      pair!.every((pass) => minimumScore(scoredText(pass, 32)!) >= minimum),
    );
  const breadcrumbName = matchesScrolledName(fields, department, cellPairs);
  if (
    person.s !== name &&
    !joinedGender &&
    !verifiedRow &&
    !breadcrumbName &&
    !recoveredShortRow &&
    !(
      confirmedCell &&
      person.s.length === name.length &&
      ([...person.s].filter((c, i) => c !== name[i]).length === 1 ||
        repeatedName)
    )
  ) {
    const mismatch = issue(
      "KUPID 확인 필요 · 성명 불일치 · " +
        (p.desktop
          ? "PC"
          : !number
            ? "학번 판독"
            : !matchingPages.some(Boolean)
              ? "기본정보 이름 줄"
              : !cellPair
                ? "이름 칸 재판독"
                : person.s.length !== name.length
                  ? "이름 길이"
                  : "이름 칸과 본문 대조"),
    );
    if (!graduate && !p.desktop) {
      // Only the count and reason go to the reviewer. The normal server
      // comparison can still verify the ID without saving any OCR text.
      const cells = [
        ...(Array.isArray(p.nameCell) ? p.nameCell : []),
        ...(Array.isArray(p.nameWide) ? p.nameWide : []),
      ].map((pass) => scoredText(pass, 32));
      const exact = cells.filter((v) => v?.s === name);
      const strong = exact.filter((v) => v && minimumScore(v) >= minimum);
      const detail =
        conflictingProfile || otherProfileName
          ? "본문 상충"
          : !profileNumber
            ? "본문 학번 미확인"
            : id.s !== original.s
              ? "숫자 칸 대조 필요"
              : person.s.length > name.length
                ? "이름 줄 길이 초과"
                : person.s.length === name.length
                  ? "이름 줄 상충"
                  : "이름 줄 잘림";
      mismatch.issue += ` · 이름 칸 ${cells.length}회 중 일치 ${exact.length}회(고신뢰 ${strong.length}회) · ${detail}`;
      if (profileNumber && number && id.s === original.s)
        mismatch.checkNumber = number.s;
    }
    return mismatch;
  }
  return {
    joinedGender,
    cellPairs,
    conflictingProfile,
    otherProfileName,
    confirmedCell,
    consistentProfile,
    separated,
    verifiedRow,
    breadcrumbName,
  };
}
