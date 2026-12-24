// Never trust OCR output from an applicant. Run only on retrieved evidence.
type Verdict = { issue: string; checkNumber?: string };
const compact = (s: string) => s.normalize("NFC").replace(/\s/g, "");
const issue = (issue: string): Verdict => ({ issue });
export function inWindow(text: string) {
  const dates = [
    ...text.matchAll(/2026\s*[년.\/-]\s*12\s*[월.\/-]\s*(\d{1,2})(?!\d)/g),
  ];
  const times = [
    ...text.matchAll(
      /(?<![\d:])(?:(오전|오후)\s*)?(\d{1,2})\s*:\s*([0-5]\d)(?::([0-5]\d))?(?![\d:])/g,
    ),
  ];
  if (dates.length !== 1 || times.length !== 1) return false;
  const day = Number(dates[0][1]);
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
// Only an explicit completed journey qualifies. A payment or a boarding pass alone is insufficient.
function used(leg: any, text: string, now: number) {
  if (
    /취소|환불|반환|미결제|대기|예정|거절|견본|미탑승|미사용|미이용|미승차|미완료|완료전|완료후|완료시(?!내버스)|완료예|완료아님|완료되지|완료하지|완료안됨|탑승수속|체크인/.test(
      text,
    )
  )
    return false;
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

// The portal places an unlabelled name and student number between 기본정보
// and the semester. Keep line boundaries to distinguish the next semester digit.
function academicRecord(name: string, department: string, scan: Scan): Verdict {
  const readings = [scan, ...scan.variants!];
  if (scan.academicBest !== undefined) readings.push(scan.academicBest);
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
  const statusLabel = /^(학사학위취득유예|졸업유예|초과학기|재학|휴학|수료)$/;
  // Match a whole department or major, never a substring of another major.
  const subject = (value: string) =>
    value.replace(/^(.{2,}?)(?:학과|전공)$/u, "$1");
  let nameConflict = false;
  for (const [passIndex, pass] of readings.entries()) {
    const parsed = scoredText(pass);
    if (!parsed) return issue("학적정보 판독 정보 확인 필요");
    const { s, scores } = parsed;
    if (/대학원|석사|박사|석[·ㆍ.]?박|수료후연구/.test(s))
      return issue("대학원 과정 · 학부생만 신청 가능");
    if (
      /제적|자퇴|미재학|졸업(?!유예)|학위수여|수료예정|예시|견본|샘플|증명서|사용자정보/.test(
        s,
      )
    )
      return issue("학부 학적 상태 확인 필요");
    // KUPID shows the field label even when all seven trailing digits are
    // masked. Keep the issue prefix used by the admin UI and the DB guard.
    if (/(?:^|\D)\d{6}[-‐‑‒–—−.]?\d{7}(?!\d)/u.test(s.normalize("NFKC")))
      return issue("주민등록번호 항목 · 뒷자리를 가린 화면 필요");
    const score = (index: number, length: number) =>
      scores.slice(index, index + length).reduce((a, b) => a + b, 0) / length;
    function mark(key: keyof typeof fields, index: number, length: number) {
      fields[key] = Math.max(fields[key], score(index, length));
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
    for (const row of pass.text.split("\n")) {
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
        /^(?:학번[:：]?)?((?:19|20)\d{8})(?=$|\d{1,2}학기)/,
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
        /^[가-힣]{2,6}$/.test(full) &&
        start === basic + 4 &&
        score(start, full.length) >= agreedNameMinimum
      )
        nameConflict = true;
    }
    if (idEnd < 0) continue;
    const body = s.slice(idEnd);
    const state = body.match(
      /^(?:[^가-힣]{0,6}학기)?[^가-힣]{0,4}(학사학위취득유예|졸업유예|초과학기|재학|휴학|수료)(?=개인정보|학과|$|[^가-힣])/,
    );
    if (state) {
      statuses.add(state[1]);
      mark(
        "학적상태",
        idEnd + state[0].length - state[1].length,
        state[1].length,
      );
    }
    const dept = body.match(/학과[\/／]?전공[:：]?([^\n]{1,80}?)과정[:：]?/);
    if (!dept) continue;
    const program = body.slice(dept.index! + dept[0].length);
    const degree = program.match(
      /^(?:학부학사과정|학사과정|학부과정|학부)(?=주민등록번호|$|[^가-힣])/,
    );
    if (degree)
      mark("학사과정", idEnd + dept.index! + dept[0].length, degree[0].length);
    const value = dept[1];
    const valueStart = idEnd + dept.index! + dept[0].indexOf(value);
    const parts = value.match(/^([^()（）]+)[(（]([^()（）]+)[)）]$/u);
    if (value === department) mark("학과", valueStart, value.length);
    const faculty = parts?.[1] ?? value;
    if (subject(faculty) === subject(department))
      mark("학과", valueStart, faculty.length);
    if (
      parts &&
      !department.endsWith("학과") &&
      subject(parts[2]) === subject(department)
    )
      mark("학과", valueStart + faculty.length + 1, parts[2].length);
  }
  if (numbers.size > 1) return issue("학번 판독 결과 불일치");
  if (statuses.size > 1) return issue("학적 상태 불일치");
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
  if (student && !d.known) return issue("학번 확인 필요");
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
  if (student) {
    if (d.proof !== "kupid") return issue("KUPID 학적정보 재제출 필요");
    return academicRecord(name, department, scan);
  }
  const fields = { 학교: -1, 증명서: -1, 이름: -1, 학과: -1 };
  let nameMinimum = minimum;
  let nameLabel = false;
  const titles = new Set<string>();
  for (const pass of [scan, ...scan.variants]) {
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
      const score = values.reduce((a, b) => a + b, 0) / length;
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
    literal("학과", department);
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
        return issue("성명 불일치 확인 필요");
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
    if (result.conflict) return issue("성명 불일치 확인 필요");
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
  const all = scans.map((s) => compact(s.text)),
    s = all[0],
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
  for (const leg of d.legs) {
    const ends = compact(leg.route).split(/→|->|~|에서/);
    if (
      ends.length !== 2 ||
      ends.some((x) => x.length < 2) ||
      ends[0] === ends[1]
    )
      return issue("출발지·도착지 확인 필요");
    const matches = all.flatMap((t, i) => {
      if (!receiptDate(leg, t) || !used(leg, t, now)) return [];
      const prices = [
        ...t.matchAll(/(?:결제금액|승인금액|실결제액)[:：₩]?([\d,]+)원/g),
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
