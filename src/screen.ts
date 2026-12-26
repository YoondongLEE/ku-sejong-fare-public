// Never trust OCR output from an applicant. Run only on retrieved evidence.
type Verdict = { issue: string; checkNumber?: string };
const compact = (s: string) => s.normalize("NFC").replace(/\s/g, "");
const issue = (issue: string): Verdict => ({ issue });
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
function receiptDate(leg: any, text: string) {
  const local = ["시내버스", "지하철", "택시"].includes(leg.method);
  if (!local && !["기차", "고속버스", "비행기"].includes(leg.method))
    return false;
  const expected = leg.paidAt;
  if (
    typeof expected !== "string" ||
    !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(expected)
  )
    return false;
  const day = expected.slice(0, 10);
  if (
    local
      ? day < "2026-12-26" || day > "2026-12-28"
      : expected < "2026-12-23T20:00"
  )
    return false;
  const dates = [
    ...text.matchAll(
      /(결제일시|결제일자|결제일|승인일시|승인일자|승인일|거래일시|거래일자|거래일|이용일시|이용일자|이용일)?[:：]?(\d{4})[년.\/-](\d{1,2})[월.\/-](\d{1,2})(?=\d{1,2}:|\D|$)일?/g,
    ),
  ];
  const labeled = dates.filter(
    (x) => x[1] && (local || !x[1].startsWith("이용")),
  );
  const picked =
    local && !labeled.length && dates.length === 1 ? dates : labeled;
  if (picked.length !== 1) return false;
  const [full, , year, month, date] = picked[0];
  if (day !== year + "-" + month.padStart(2, "0") + "-" + date.padStart(2, "0"))
    return false;
  if (day !== "2026-12-23") return true;
  const time = text
    .slice(picked[0].index! + full.length)
    .match(/^(오후)?(\d{1,2}):([0-5]\d)(?!\d)/);
  if (!time) return false;
  const hour = Number(time[2]);
  if (time[1] && (hour < 1 || hour > 12)) return false;
  const h = time[1] ? (hour % 12) + 12 : hour;
  return h >= 20 && h <= 23 && expected.slice(11) === h + ":" + time[3];
}
// Only standalone policy links/headings are neutral. Leave every other
// cancellation, refund, and partial refund reference in the status check.
function receiptStatus(raw: string) {
  // "결제 취소 안내" or "부분 환불 안내" can be a transaction notice.
  if (
    /(?:결제|승인|카드|부분|일부|전체|전액|거래|예약|신청)(?:취소|환불)안내/u.test(
      compact(raw),
    )
  )
    return compact(raw);
  return compact(
    raw.replace(
      /(^|[\s|·])(?:취소\s*(?:및|[\/·ㆍ])\s*환불|환불|취소)\s*(?:(?:규정|정책)(?:\s*안내)?|안내)(?:\s*보기)?(?=[ \t]*(?:\r?$|[>›»]))/gmu,
      "$1",
    ),
  );
}
// Only an explicit completed journey qualifies. A payment or a boarding pass alone is insufficient.
function unusableTrip(status: string) {
  return /취소|환불|반환|미결제|대기|예정|거절|견본|미탑승|미사용|미이용|미승차|미완료|완료전|완료후|완료시(?!내버스)|완료예|완료아님|완료되지|완료하지|완료안됨|탑승수속|체크인/.test(
    status,
  );
}
function used(leg: any, text: string, status: string, now: number) {
  if (unusableTrip(status)) return false;
  if (!/(탑승|승차|이용|운행|하차)완료/.test(text)) return false;
  const today = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
  if (leg.paidAt.slice(0, 10) > today) return false;
  if (["택시", "시내버스", "지하철"].includes(leg.method)) return true;
  const dates = [
    ...text.matchAll(
      /(?:탑승|이용|승차|운행)일(?:시|자)?[:：]?(\d{4})[년.\/-](\d{1,2})[월.\/-](\d{1,2})(?=\d{1,2}:|\D|$)/g,
    ),
  ];
  if (dates.length !== 1) return false;
  const [, y, m, d] = dates[0];
  const trip = y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0");
  const date = new Date(trip + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === trip &&
    trip >= leg.paidAt.slice(0, 10) &&
    trip <= today
  );
}
// Token scores come only from the authenticated worker. Every reading is of
// the same file. Never join partial strings from different readings.
type Reading = { text: string; confidence: number; scores?: number[] };
type Scan = Reading & {
  variants?: Reading[];
  academicBest?: Reading;
  certificateRows?: Reading[];
  portal?: {
    grade: string;
    desktop: boolean;
    name: Reading;
    status: Reading;
    original: Reading;
    digits: Reading;
    program?: Reading;
    nameCell?: Reading[];
    nameWide?: Reading[];
    monitor?: Reading;
  };
  focus?: {
    row?: Reading[];
    value?: Reading[];
    word?: Reading[];
    normal?: Reading[];
  };
};
const minimum = 88;
const agreedNameMinimum = 80;
const nameField = /(?:성명|이름)(?:[(（]한글[)）])?[:：·.ㆍ|﹕︓∶]{0,2}/g;
const nextField =
  /^(?:학번|소속|학과|생년|주민|성별|전공|대학|학위|입학|졸업|국적|주소|학적|발급번호|증서번호)/u;

function scoredText(pass: Reading, limit = 12000) {
  if (
    !pass ||
    typeof pass?.text !== "string" ||
    pass.text.length > limit ||
    !Array.isArray(pass.scores) ||
    pass.scores.length > limit ||
    pass.scores.some((x) => !Number.isFinite(x) || x < 0 || x > 100)
  )
    return;
  const words = pass.text.match(/\S+/g) ?? [];
  if (words.length !== pass.scores.length) return;
  let s = "";
  const scores: number[] = [];
  for (const [i, word] of words.entries()) {
    const normalized = compact(word);
    s += normalized;
    for (let j = 0; j < normalized.length; j++) scores.push(pass.scores[i]);
  }
  return { s, scores };
}

// A crop can supply only a complete name. Neither the expected name nor its
// length is sent to the worker. Require agreement across both language models.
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

// OCR often reads a middle dot as a dash or colon. Ignore separators only between
// Korean syllables in department fields, never in names, IDs or status.
const departmentSeparator =
  /(?<=[가-힣])[·.．ㆍ•・･/／⋅∙:：∶\p{Pd}−]+(?=[가-힣])/gu;
function departmentKey(value: string) {
  return value.replace(departmentSeparator, "");
}
function departmentScores(value: string, scores: number[]) {
  for (const match of [...value.matchAll(departmentSeparator)].reverse())
    scores.splice(match.index!, match[0].length);
  return scores;
}
function departmentScore(value: string, scores: number[]) {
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
function portalDepartment(value: string, department: string) {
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
function alumniDepartments(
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

// For a weaker grade-layout name, require a second model to read the same
// complete name in the first profile row and the same student number below.
function confirmsProfileName(pass: Reading, name: string, number: string) {
  const parsed = scoredText(pass);
  if (!parsed || !/^[가-힣]{2,6}$/u.test(name)) return false;
  const parts = pass.text.normalize("NFC").split(/기\s*본\s*정\s*보/u);
  if (parts.length !== 2) return false;
  const [row, ...rest] = parts[1].trim().split(/\r?\n/u);
  const full = compact(row);
  if (
    full !== name &&
    compact(row.replace(/\s+(?:[^\p{L}\p{N}\s]\s*)?[남여]\s*$/u, "")) !== name
  )
    return false;
  // A stray glyph from the adjacent profile photo can share the ID row.
  const ids = rest
    .slice(0, 4)
    .flatMap(
      (line) => compact(line).match(/(?<!\d)(?:19|20)\d{8}(?!\d)/g) ?? [],
    );
  if (ids.length !== 1 || ids[0] !== number) return false;
  const start = compact(parts[0]).length + 4;
  const scores = parsed.scores.slice(start, start + name.length);
  return (
    scores.reduce((sum, v) => sum + v, 0) / name.length >= agreedNameMinimum
  );
}

// Restrict exclusions to the current badge. History fields never establish graduation.
function conflictingGraduateStatus(text: string) {
  return /\d학[년기][:：]?(?:재학|휴학|수료|초과학기|학사학위취득유예|졸업(?:유예|예정|일자|일시|연도|년도|학기|취소|불가|요건|신청)|미졸업|제적|자퇴|미재학)/u.test(
    text,
  );
}

// Score the two fields separately within one KUPID block. A separator
// inside a major must not hide the degree, or vice versa.
function programFields(text: string) {
  const label = text.match(/학과[\/／]?전공[:：]?/u);
  if (!label) return {};
  const start = label.index! + label[0].length;
  const block = text
    .slice(start, start + 110)
    .split(
      /주민등록번호|지도교수|은행명|계좌번호|졸업일자|졸업[년연]|입학사항|학과[\/／]?전공/u,
      1,
    )[0];
  const boundary = block.match(/과정[:：]?/u);
  if (!boundary || boundary.index! > 80) return {};
  const offset = boundary.index! + boundary[0].length;
  const degree = block
    .slice(offset)
    .match(/^(학부학사과정|학사과정|학부과정|학부)(?=$|[^가-힣])/u);
  return {
    major: { value: block.slice(0, boundary.index), start },
    degree: degree && { value: degree[1], start: start + offset },
  };
}

// A worker-only layout links a name, number, and the status beside the grade.
// The PC form has its department and degree in the same horizontal band.
function gradeRecord(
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
  const joinedGender =
    person.s.length === name.length + 1 &&
    person.s.startsWith(name) &&
    /[남여]$/u.test(person.s);
  const validNumber = /^(19|20)\d{8}$/;
  const minimumScore = (v: NonNullable<ReturnType<typeof scoredText>>) =>
    v.s.length ? Math.min(...v.scores) : -1;
  if (
    validNumber.test(original.s) &&
    validNumber.test(id.s) &&
    original.s !== id.s
  ) {
    // The sparse Korean OCR row is also one of the page variants.
    // Only trust the isolated digits when the other page models read the
    // same complete number in the profile. Never generate or guess digits.
    // Spacing, photo noise and the grade icon can separate OCR lines.
    // Bind each vote to the profile, before its department field. The
    // submitted number must still match in the database before approval.
    const supports = (v: typeof person | undefined) => {
      if (!v) return false;
      const basic = v.s.indexOf("기본정보");
      const at = v.s.indexOf(id.s);
      const prefix = v.s.slice(Math.max(0, basic + 4), at);
      const after = v.s.slice(at + 10, at + 36);
      return (
        at >= 0 &&
        at > basic &&
        at !== 0 &&
        at === v.s.lastIndexOf(id.s) &&
        !/\d/.test(v.s[at - 1]) &&
        !/학과[\/／]?전공|계좌번호|주민등록번호/.test(prefix) &&
        prefix.slice(-100).includes(name) &&
        (!/^\d/.test(after) || after.startsWith(p.grade)) &&
        (after.includes(p.grade) || after.includes(status.s))
      );
    };
    if (minimumScore(id) < minimum)
      return issue("학번 판독 결과 불일치 · 숫자 칸 확인 필요");
    if (
      minimumScore(original) >= minimum ||
      pages.some(
        (v) =>
          v &&
          [
            ...v.s.matchAll(/(?:^|\D)((?:19|20)\d{8})(?=\d{1,2}학[년기])/gu),
          ].some(
            (m) =>
              m[1] !== id.s &&
              v.scores
                .slice(m.index! + m[0].length - 10, m.index! + m[0].length)
                .every((x) => x >= minimum),
          ),
      )
    )
      return issue("학번 판독 결과 불일치 · 서로 다른 고신뢰 학번");
    if (
      !scan.academicBest ||
      !supports(pages[3]) ||
      !pages.slice(0, 2).some(supports)
    )
      return issue("학번 판독 결과 불일치 · 본문 교차 확인 필요");
  }
  let number = [id, original].find(
    (v) => validNumber.test(v.s) && minimumScore(v) >= minimum,
  );
  if (
    !number &&
    !graduate &&
    scan.academicBest &&
    validNumber.test(id.s) &&
    id.s === original.s &&
    Math.min(minimumScore(id), minimumScore(original)) >= 70 &&
    Math.max(minimumScore(id), minimumScore(original)) >= 80 &&
    person.s === name &&
    minimumScore(person) >= minimum
  ) {
    // The two cell reads must agree with both page models in the
    // name/grade block. The sparse page is already counted as original.
    // Send only this exact ID to the existing server-side member check.
    const confirms = (index: number) => {
      const page = pages[index];
      if (!page) return false;
      const start = page.s.indexOf("기본정보");
      const at = page.s.indexOf(id.s);
      if (
        start < 0 ||
        at < start + 4 ||
        at > start + 104 ||
        at !== page.s.lastIndexOf(id.s)
      )
        return false;
      const before = page.s.slice(start + 4, at);
      const after = page.s.slice(at + 10);
      // Preserve the token boundary: the Latin name above the ID can
      // end in OCR digits which compact() would join to the ID.
      return (
        readings[index].text.split(/\s+/u).includes(id.s) &&
        before.includes(name) &&
        !/학과|주민등록번호|계좌번호/u.test(before) &&
        after.startsWith(p.grade) &&
        after
          .slice(p.grade.length)
          .replace(/^[^가-힣\d]{0,3}/u, "")
          .startsWith(status.s)
      );
    };
    const conflicting = readings.some((reading) =>
      reading.text
        .split(/학\s*과\s*[\/／]?\s*전\s*공|주민등록번호|계좌번호/u, 1)[0]
        .split(/\s+/u)
        .some((token) => validNumber.test(token) && token !== id.s),
    );
    if (conflicting)
      return issue("학번 판독 결과 불일치 · 본문 교차 확인 필요");
    if (confirms(3) && (confirms(0) || confirms(1))) number = id;
  }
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
  if (
    person.s !== name &&
    !joinedGender &&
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
    const heading = s.match(/학사행정|KUPID|ams\.korea\.ac\.kr/i);
    const index = s.indexOf("학적정보");
    if (index >= 0) title = Math.max(title, score(v, index, 4));
    if (heading && index > heading.index!) {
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
    const { major, degree } = programFields(v.s);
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
  const missing = [];
  if (!change && !basic) missing.push("기본정보 배치");
  if (
    !p.desktop &&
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
    (title < minimum || (school < minimum && !(basic && change)))
  )
    missing.push("학사행정·학적정보");
  if (!number) missing.push("학번");
  const nameScore = minimumScore(person);
  if (
    (nameScore < minimum || joinedGender) &&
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
  if (degreeScore < minimum) missing.push("학사과정");
  return missing.length
    ? issue("KUPID 확인 필요 · " + missing.join(", "))
    : { issue: "", checkNumber: number!.s };
}

// The portal places an unlabelled name and student number between 기본정보
// and the semester. Keep line boundaries to distinguish the next semester digit.
function academicRecord(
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
  // In the non-spatial path a bare 졸업 line could be an unrelated
  // heading. Alumni must match the complete grade + status after the ID.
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
      const full =
        line === name ? line : compact(row.trim().replace(/\s+[남여]$/u, ""));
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
    const { major, degree } = programFields(body);
    if (degree) mark("학사과정", idEnd + degree.start, degree.value.length);
    if (!major?.value) continue;
    const value = major.value;
    const valueStart = idEnd + major.start;
    const part = portalDepartment(value, department);
    if (part) mark("학과", valueStart + value.indexOf(part), part.length);
  }
  if (byGrade) return gradeRecord(name, department, scan, readings, graduate);
  if (numbers.size > 1)
    return issue("학번 판독 결과 불일치 · 학번 줄 확인 필요");
  if (statuses.size > 1) return issue("학적 상태 불일치");
  if (fields.기본정보 < 0)
    return issue("KUPID 확인 필요 · 기본정보 배치 판독 실패");
  const missing = Object.entries(fields)
    .filter(([, v]) => v < minimum)
    .map(([k]) => k);
  const best = Math.max(...names);
  if (nameConflict) missing.push("성명 불일치");
  else if (best < minimum && !names.every((v) => v >= agreedNameMinimum))
    missing.push(best < 0 ? "이름" : "이름(" + Math.floor(best) + "점)");
  const reason = missing.length
    ? "KUPID 확인 필요 · " + missing.join(", ")
    : "";
  return fields.학번 >= minimum &&
    fields.학적정보 >= minimum &&
    fields.학사과정 >= minimum
    ? { issue: reason, checkNumber: [...numbers][0] }
    : issue(reason);
}

function certificate(d: any, scan: Scan, legacy = false): Verdict {
  if (!d?.name || !d.department) return issue("이름 또는 소속 확인 필요");
  const student = d.role === "student";
  const graduatePortal = d.role === "alumni" && d.proof === "kupid";
  if ((student || graduatePortal) && !d.known) return issue("학번 확인 필요");
  if (!["student", "alumni"].includes(d.role))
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
    function record(field: keyof typeof fields, index: number, length: number) {
      const values = scores.slice(index, index + length);
      const score =
        field === "학과"
          ? departmentScore(s.slice(index, index + length), values)
          : values.reduce((a, b) => a + b, 0) / length;
      fields[field] = Math.max(fields[field], score);
    }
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

export function screen(q: any, scans: Scan[], now = Date.now()): Verdict {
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
  const all = scans.map(({ text }) => ({
    text: compact(text),
    status: receiptStatus(text),
  }));
  for (const leg of d.legs) {
    const ends = compact(leg.route).split(/→|->|~|에서/);
    if (
      ends.length !== 2 ||
      ends.some((x) => x.length < 2) ||
      ends[0] === ends[1]
    )
      return issue("출발지·도착지 확인 필요");
    const matches = all.flatMap(({ text: t, status }, i) => {
      if (!receiptDate(leg, t) || !used(leg, t, status, now)) return [];
      const prices = [
        ...t.matchAll(
          /(?:결제금액|결제총액|총결제액|승인금액|실결제액)[:：₩]?([\d,]+)원/g,
        ),
      ];
      const transport =
        leg.method === "기차"
          ? /기차|열차|고속철도|무궁화|KTX|SRT/i.test(t)
          : leg.method === "비행기"
            ? /비행기|항공/.test(t)
            : t.includes(leg.method);
      return transport &&
        t.includes(ends[0]) &&
        t.indexOf(ends[1]) > t.indexOf(ends[0]) &&
        prices.length === 1 &&
        Number(prices[0][1].replaceAll(",", "")) === leg.won &&
        /(?:승인번호|승차권번호|거래번호)[:：]?\d{5,}/.test(t)
        ? [i]
        : [];
    });
    if (matches.length !== 1)
      return issue("실제 이용 완료·날짜·금액·구간·환불 여부 확인 필요");
    all.splice(matches[0], 1);
  }
  return issue("");
}

// Second readings are requested only by the authenticated worker. Never send a
// duplicate, a definite exclusion, or a successful image to a second provider.
export function visionCandidates(
  task: any,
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
      (leg: any) =>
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
export function visionDecision(
  task: any,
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
