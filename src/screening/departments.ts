// 학부와 전공명을 비교할 때만 표기 차이를 허용한다. 다른 전공으로 대체할 수 없다.

// OCR often reads a middle dot as a dash or colon. Ignore separators only between
// Korean syllables in department fields, never in names, IDs or status.
const departmentSeparator =
  /(?<=[가-힣])[·.．ㆍ•・･/／⋅∙:：∶\p{Pd}−]+(?=[가-힣])/gu;

// 한글 음절 사이의 구분 기호만 지워 학과와 전공 이름을 비교한다.
export function departmentKey(value: string) {
  return value.replace(departmentSeparator, "");
}

// 학과명 후보에 대응하는 글자의 점수를 수집한다.
export function departmentScores(value: string, scores: number[]) {
  for (const match of [...value.matchAll(departmentSeparator)].reverse())
    scores.splice(match.index!, match[0].length);
  return scores;
}

// 일치한 학과명 구간의 판독 신뢰도를 계산한다.
export function departmentScore(value: string, scores: number[]) {
  const letters = departmentScores(value, scores);
  return letters.reduce((a, b) => a + b, 0) / letters.length;
}

// Match complete names for every department. Both "학과" and "과" are
// possible endings: the 학 in 공학과 can be part of the program name.
function subjectForms(part: string) {
  part = departmentKey(part);
  const forms = new Set([part]);
  for (const suffix of ["전공", "학과", "과", "학부"]) {
    if (part.endsWith(suffix) && part.length >= suffix.length + 2)
      forms.add(part.slice(0, -suffix.length));
  }
  return forms;
}

// 학과·전공을 비교할 부분을 구분한다.
function departmentPart(value: string, department: string) {
  const typed = department.replace(/[()（）]/gu, "");
  const forms = subjectForms(typed);
  const matches = (label: string) =>
    [...subjectForms(label)].some((form) => forms.has(form));
  if (matches(value)) return value;
  const parts =
    value.match(/^([^()（）]+)[(（]([^()（）]+)[)）]$/u) ??
    value.match(/^(.{2,}?학부)(.{2,})$/u);
  const faculty = parts?.[1] ?? value;
  if (parts && matches(faculty + parts[2])) return value;
  const college = typed.match(/^[가-힣]{2,12}대학(.{2,}(?:학부|학과))$/u);
  if (college && departmentKey(college[1]) === departmentKey(faculty))
    return faculty;
  if (matches(faculty)) return faculty;
  // Two explicitly different department names are not aliases just
  // because an unqualified parenthetical abbreviation happens to match.
  if (
    parts &&
    faculty.endsWith("학과") &&
    typed.endsWith("학과") &&
    !/(전공|과)$/.test(parts[2]) &&
    departmentKey(parts[2]) !== departmentKey(typed)
  )
    return;
  if (parts && matches(parts[2])) return parts[2];
}

// Sejong faculty/major directory and older cohorts' tuition table:
// https://sejong.korea.ac.kr/bbs/kucec/132/165755/download.do
// https://sejong.korea.ac.kr/sites/koreaSejong/download/%EB%8C%80%ED%95%9925.pdf
const facultyMajors = new Map<string, string[]>([
  ["응용수리과학부", ["데이터계산과학", "사이버보안"]],
  ["디스플레이반도체물리학부", ["디스플레이융합", "반도체물리"]],
  ["글로벌학부", ["한국학", "중국학", "영미학", "독일학"]],
  ["융합경영학부", ["글로벌경영", "디지털경영"]],
  ["공공사회통일외교학부", ["공공사회학", "통일외교안보"]],
  ["경제통계학부", ["경제정책학", "국가통계", "빅데이터"]],
  ["국제스포츠학부", ["스포츠과학", "스포츠비즈니스"]],
  ["문화창의학부", ["미디어문예창작", "미디어문예창작학", "문화콘텐츠"]],
  ["문화유산학부", ["고고미술사학", "문화ICT융합"]],
]);

// Match the full faculty, optionally followed by its major. When KUPID
// gives a specific major, never substitute a sibling from the directory.

// 포털에 표시된 학부·전공과 신청서 표기를 대조한다.
export function portalDepartment(value: string, department: string) {
  const direct = departmentPart(value, department);
  if (direct) return direct;
  const key = departmentKey(value);
  const parts = key.match(/^(.+?학부)(?:[(（]([^()（）]+)[)）]|(.+))?$/u);
  if (!parts) return;
  const faculty = parts[1];
  const explicit = parts[2] ?? parts[3];
  const majors = explicit
    ? [explicit.replace(/전공$/u, "")]
    : facultyMajors.get(faculty);
  if (!majors) return;
  const base = faculty.slice(0, -2);
  const typed = subjectForms(department.replace(/[()（）]/gu, ""));
  for (const major of majors) {
    if (major.length < 2) continue;
    // Accept both a full concatenation and a shared suffix/prefix,
    // e.g. 공공사회통일외교 + 통일외교안보 → 공공사회통일외교안보.
    if (typed.has(faculty + major) || typed.has(base + major)) return value;
    for (let n = Math.min(base.length, major.length - 1); n >= 2; n--) {
      if (base.endsWith(major.slice(0, n))) {
        if (typed.has(base + major.slice(n))) return value;
        break;
      }
    }
  }
}

// Match complete fields on graduation certificates. Retain the original
// offsets of the faculty and major, including when the college precedes them.

// 졸업 증빙에 쓰인 학과 표기를 비교할 후보를 구성한다.
export function alumniDepartments(
  s: string,
  ends: Set<number>,
  department: string,
  name: string,
  record: (field: "학과", index: number, length: number) => void,
) {
  let start = 0;
  for (const end of ends) {
    const line = s.slice(start, end);
    const base = start;
    start = end;
    const label =
      /(?:소속|학과[\/／]전공|제[12]전공|전공명|학과명|학과[:：]|전공[:：])[:：]?/u.exec(
        line,
      );
    let from = label ? label.index + label[0].length : 0;
    if (!label) {
      // Some OCR modes join a standalone department row to the previous one.
      const header = line.match(/^(?:.*졸업증명서)?(?:성명[:：]?)?/u)![0];
      from = header.length;
      if (/성명[:：]?$/.test(header) && line.startsWith(name, from))
        from += name.length;
      from += line.slice(from).match(/^학번(?:19|20)\d{8}/)?.[0].length ?? 0;
    }
    const value = line
      .slice(from)
      .split(
        /입학일|졸업일|학위등록|학위종별|생년월일|성명|제[12]전공|[\[【]/u,
        1,
      )[0];
    if (
      !value ||
      value.length > 80 ||
      (!label && !/(?:학과|학부|전공|과)[)）]?$/.test(value))
    )
      continue;
    const college = value.match(/^[가-힣]{2,16}대학(?=.{2,})/u)?.[0];
    for (const candidate of college
      ? [value, value.slice(college.length)]
      : [value]) {
      const part = departmentPart(candidate, department);
      if (part)
        record(
          "학과",
          base +
            from +
            value.length -
            candidate.length +
            candidate.indexOf(part),
          part.length,
        );
    }
  }
}
