import test from "node:test";
import assert from "node:assert/strict";
import { screen as classify } from "../src/screen.ts";
const screen = (q, scans) =>
  classify(q, scans, Date.parse("2026-12-30T12:00:00+09:00"));
const scan = (text, confidence = 95) => ({ text, confidence });
test("졸업증명서 판독 조건과 직접 검토 사유", () => {
  const details = {
    known: true,
    role: "alumni",
    name: "홍길동",
    department: "경영학과",
  };
  const q = { kind: "verify", details };
  const text = "고려대학교 졸업증명서 성명 홍길동 학번 2016123456 경영학과";
  assert.deepEqual(screen(q, [scan(text, 88)]), {
    issue: "",
  });
  assert.equal(screen(q, [scan(text, 87)]).issue, "판독 신뢰도 부족");
  assert.equal(
    screen({ ...q, duplicate: true }, [scan(text)]).issue,
    "중복 의심",
  );
  assert.ok(screen(q, [scan(text.replace("홍길동", "김가상"))]).issue);
  const noNumber = text.replace("학번 2016123456 ", "");
  const alumni = { ...q, details: { ...details, known: false } };
  assert.deepEqual(screen(alumni, [scan(noNumber)]), { issue: "" });
  for (const field of ["고려대학교", "졸업증명서", "홍길동", "경영학과"])
    assert.ok(screen(alumni, [scan(noNumber.replace(field, ""))]).issue);
});
test("영수증 구간별 일대일 매칭, 취소 및 불일치 보류", () => {
  const leg = {
    route: "서울 → 조치원",
    method: "기차",
    paidAt: "2026-12-27T00:00",
    won: 13000,
  };
  const q = { kind: "request", details: { status: "REVIEW", legs: [leg] } };
  const t =
    "결제일 2026.12.27 탑승일 2026.12.27 탑승완료 열차 서울 조치원 결제금액 13,000원 승인번호 12345678";
  assert.equal(screen(q, [scan(t)]).issue, "");
  for (const s of [
    t + " 취소",
    t + " 환불 완료",
    t.replace("탑승완료", "탑승예정"),
    t.replace("탑승완료", ""),
    t.replace("탑승일 2026.12.27", "탑승일 2026.12.31"),
    t.replace("13,", "12,"),
    t.replace("27", "28"),
    t.replace("서울", "천안"),
  ])
    assert.ok(screen(q, [scan(s)]).issue);
});
test("한국 시간 행사 인증 경계 및 모호한 정보는 직접 검토", () => {
  const review = (time) =>
    screen({ kind: "attendance" }, [
      scan("총학생회 행사 고려대학교 세종캠퍼스 테니스장 촬영 " + time),
    ]).issue;
  for (const t of [
    "2026.12.27 09:00",
    "2026년 12월 27일 오후 11:59",
    "2026-12-28 00:00",
    "2026년 12월 28일 오전 12:05",
    "2026.12.28 06:00",
  ])
    assert.equal(review(t), "");
  for (const t of [
    "2026.12.27 08:59",
    "2026.12.28 06:00:01",
    "2026.12.28 06:01",
    "2026.12.28 오후 1:00",
    "2026.12.28 25:01",
    "2026.12.27 12:10 08:30",
    "2026.12.29 04:40",
  ])
    assert.ok(review(t));
});

test("23일 결제 시각과 탑승일 구분 및 26~28일 시내 교통", () => {
  const check = (method, paidAt, when) =>
    screen(
      {
        kind: "request",
        details: {
          status: "REVIEW",
          legs: [{ method, paidAt, route: "서울 → 세종", won: 3000 }],
        },
      },
      [
        scan(
          when +
            " 이용완료 " +
            method +
            " 서울 세종 결제금액 3000원 승인번호 123456",
        ),
      ],
    ).issue;
  for (const method of ["기차", "비행기", "고속버스"]) {
    const at = "2026-12-23T20:00";
    assert.equal(
      check(method, at, "결제일시 2026-12-23 20:00 탑승일 2026-12-27"),
      "",
    );
    for (const t of [
      "탑승일 2026-12-23 20:00",
      "결제일시 2026-12-23 19:59",
      "결제일 2026-12-23",
      "결제일 2026-12-22 탑승일 2026-12-27",
    ])
      assert.ok(check(method, at, t));
    assert.equal(
      check(method, "2026-12-29T00:00", "승인일 2026-12-29 탑승일 2026-12-29"),
      "",
    );
  }
  for (const method of ["택시", "시내버스", "지하철"])
    for (const d of [25, 26, 27, 28, 29])
      assert.equal(
        !check(method, "2026-12-" + d + "T00:00", "이용일 2026-12-" + d),
        d >= 26 && d <= 28,
      );
});

test("학번이 없는 졸업증명서는 네 항목을 확인하고 재학생은 학번이 필요합니다", () => {
  const details = {
    known: false,
    role: "alumni",
    name: "김가상",
    department: "국어국문학과",
  };
  const read = (text) => ({
    text,
    confidence: 61,
    scores: text.split(/\s+/).map(() => 95),
  });
  const input = read(
    "고려대학교 졸업증명서 성 명 (한글) : 김 가 상\n국어국문학과",
  );
  const check = (x, d = details) =>
    screen({ kind: "verify", details: d }, [{ ...x, variants: [x, x] }]);
  assert.deepEqual(check(input), { issue: "" });
  assert.deepEqual(check(input, { ...details, known: true }), { issue: "" });
  assert.ok(check(input, { ...details, conflict: true }).issue);
  assert.ok(check(input, { ...details, role: "student" }).issue);
  assert.ok(check(read(input.text.replace("김 가 상", "김 가"))).issue);
  assert.ok(check(read(input.text.replace("성 명", "담당자"))).issue);
  assert.ok(check({ ...input, scores: input.scores.map(() => 87) }).issue);
});

test("성명 줄을 재판독할 때 같은 증명서의 두 모델이 이름 전체를 확인합니다", () => {
  const details = { role: "alumni", name: "김가상", department: "경영학과" };
  const read = (text, score = 94) => ({
    text,
    confidence: score,
    scores: (text.match(/\S+/g) ?? []).map(() => score),
  });
  const page = read("고려대학교 졸업증명서 경영학과\n성 명 : 김 가", 55);
  const title = read("고려대학교 졸업증명서 경영학과");
  const row = read("성 명 ： 김 가 상"),
    value = read(". 김가상");
  const focus = { row: [row, row], value: [value, value] };
  const check = (extra, base = page, second = title) =>
    screen({ kind: "verify", details }, [
      { ...base, variants: [second, title], focus: extra },
    ]);
  assert.deepEqual(check(focus), { issue: "" });
  assert.deepEqual(check({ row: [row, read("")], value: [read(""), value] }), {
    issue: "",
  });
  assert.ok(check({ row: [row, read("김가상")] }).issue);
  assert.ok(check({ row: [row, read("성명 김가상호")] }).issue);
  assert.ok(
    check({ row: [row, read("성명 김가순")], value: [value, value] }).issue,
  );
  assert.ok(check({ value: [value, value] }, title).issue);
  assert.ok(check(focus, page, read("성명 김가순")).issue);
  assert.ok(check({ row: [row] }).issue);
  assert.ok(check({ row: [row, { ...row, scores: [NaN] }] }).issue);
  assert.match(
    check({ value: [read("김가상", 77), read("김가상", 81)] }).issue,
    /81점/,
  );
  assert.ok(check(focus, read("견본")).issue);
  assert.ok(check({ row: [read("성명 김"), read("성명 가상")] }).issue);
  assert.ok(!check({ row: [row, read("성명 김가순")] }).issue.includes("김가"));
});

test("띄어 쓴 성명 표제와 짧은 이름 칸을 구분하고 잘린 이름은 보류합니다", () => {
  const q = {
    kind: "verify",
    details: { name: "박가상", department: "가상학과", role: "alumni" },
  };
  const read = (text, score) => ({
    ...scan(text, score),
    scores: text.split(" ").map(() => score),
  });
  const page = read("고려대학교 졸업증명서 가상학과", 94);
  const row = [read("성 명 박 가", 62), read("성 명 박 가", 62)];
  const word = [read("박 가 상", 84), read("박가상", 90)];
  const check = (focus) =>
    screen(q, [{ ...page, variants: [page, page], focus }]);
  assert.deepEqual(check({ row, word }), { issue: "" });
  assert.ok(check({ word }).issue);
  assert.ok(check({ row, word: [read("박가", 95), read("박가", 95)] }).issue);
  assert.ok(
    check({ row, word, normal: [read("박가순", 95), read("박가순", 95)] })
      .issue,
  );
  assert.deepEqual(
    check({ row, word: [read("박가상", 81), read("박가상", 87)] }),
    { issue: "" },
  );
});

test("두 모델이 성명 전체를 각각 80점 이상으로 확인한 경우에만 성명 기준을 완화합니다", () => {
  const details = {
    role: "alumni",
    known: true,
    name: "김가상",
    department: "가상학과",
  };
  const read = (text, scores) => ({ text, confidence: 85, scores });
  const check = (a, b, pageName = 86, school = 95, extra = {}) => {
    const page = read("고려대학교 졸업증명서 가상학과\n성명 김가상", [
      school,
      95,
      95,
      95,
      pageName,
    ]);
    const focus = {
      word: [read("김 가 상", [a, a, a]), read("김가상", [b])],
      ...extra,
    };
    return screen({ kind: "verify", details }, [
      { ...page, variants: [page, page], focus },
    ]);
  };
  for (const pair of [
    [80, 80],
    [86, 81],
    [88, 79],
  ]) {
    assert.deepEqual(check(...pair), { issue: "" });
  }
  assert.match(check(79.99, 86).issue, /이름/);
  assert.match(check(80, 80, 86, 87).issue, /학교/);
  assert.match(
    check(86, 85, 86, 95, {
      normal: [read("김가순", [85]), read("김가상", [85])],
    }).issue,
    /불일치/,
  );
  const oneModel = {
    word: [read("김가상", [86]), read("", [])],
    value: [read("김가상", [86]), read("", [])],
  };
  assert.match(check(86, 86, 86, 95, oneModel).issue, /이름/);
  assert.deepEqual(check(86, 86, 88, 95, oneModel), {
    issue: "",
  });
});

const portal =
  "학사행정\n학적 > 학적정보\n기본정보\n홍길동 남\n2016123456\n4학기 재학\n개인정보변경\n학과/전공\n경영학과(경영)\n과정\n학사과정";
const student = {
  kind: "verify",
  details: {
    role: "student",
    known: true,
    department: "경영학과",
    name: "홍길동",
    proof: "kupid",
  },
};
const portalRead = (text, weak = "", value = 95) => ({
  ...scan(text),
  scores: text.match(/\S+/g).map((t) => (t === weak ? value : 95)),
});
function verifyPortal(a, b = a, c = a, best = undefined, q = student) {
  return screen(q, [{ ...a, variants: [b, c], academicBest: best }]);
}
test("이름과 성별 사이에 끼어든 밑줄만 제거하고 이름 전체를 대조한다", () => {
  const check = (row) =>
    verifyPortal(portalRead(portal.replace("홍길동 남", row)));
  for (const row of ["홍 길 동 _ 여", "홍길동 _ 남"])
    assert.deepEqual(check(row), { issue: "", checkNumber: "2016123456" });
  for (const row of [
    "홍 길 순 _ 여",
    "홍 길 동 기 _ 남",
    "홍길동여",
    "홍길동 _ 김",
  ])
    assert.ok(check(row).issue, row);
});

test("오른쪽 열이 잘린 PC 화면은 학과 표제와 값을 구분하고 같은 학번과 재학 상태를 대조한다", () => {
  const id = "2016123456";
  const sparse =
    "학사-학적정보\n학적정보\n기본정보\n홍 길 동\n학과/전공\nHONG\n" +
    id +
    "\n주민등록반\n1 학 년\n재학\n은행명\n개인정보변경\n휴학연한";
  const raw = sparse
    .replace("동\n학과", "동남 학과")
    .replace(id + "\n", "~ " + id + " ");
  const noisy = raw.replace("홍 길 동남", "김가상남");
  const check = (other = sparse, best = portalRead(noisy, "김가상남", 30)) =>
    verifyPortal(
      portalRead(raw),
      portalRead(noisy, "김가상남", 25),
      portalRead(other),
      best,
    );
  assert.deepEqual(check(), {
    issue: "KUPID 확인 필요 · 오른쪽 학과명이 잘렸습니다",
    checkNumber: id,
  });
  for (const other of [
    sparse.replace("홍 길 동", "홍 길 순"),
    sparse.replace(id, "2016123457"),
    sparse.replace("재학", "휴학"),
    sparse.replace("재학", "재학예정"),
    sparse.replace("1 학 년", "2 학 년"),
    sparse.replace("학과/전공", "학과/전공 컴퓨터학과"),
    sparse.replace("은행명", ""),
    sparse + "\n석사과정",
  ]) {
    const result = check(other);
    assert.ok(result.issue);
    assert.equal(result.checkNumber, undefined);
  }
  assert.equal(check(sparse, portalRead(noisy)).checkNumber, undefined);
});

test("배치에서만 성별이 붙으면 두 이름 칸과 본문에서 성명 경계와 같은 학번을 확인한다", () => {
  const id = "2016123456";
  const text = portal
    .replace("4학기", "4학년")
    .replace("홍길동 남", "홍 길 동 남");
  const cell = portalRead("홍 길 동 남", "동", 68);
  const best = text.replace(id, "~ 1 " + id);
  const check = (patch = {}, alternate = best, first = text) =>
    verifyPortal(
      {
        ...portalRead(first, "동", 73),
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("홍길동남", "홍길동남", 87),
          nameCell: [cell, cell],
          digits: portalRead(id),
          original: portalRead(id),
          status: portalRead("재학"),
          ...patch,
        },
      },
      portalRead(text),
      portalRead(text),
      portalRead(alternate),
    );
  assert.deepEqual(check(), { issue: "", checkNumber: id });
  for (const patch of [
    { nameCell: [cell, portalRead("홍길동남")] },
    { nameCell: [cell, portalRead("홍길순 남")] },
    { nameCell: undefined },
    { name: portalRead("홍길동남", "홍길동남", 79) },
    { original: portalRead("2016123457") },
  ])
    assert.ok(check(patch).issue);
  for (const other of [
    best.replace(id, "2016123457"),
    best.replace("1 " + id, "1" + id),
    best.replace("동 남", "동남"),
    best.replace("동 남", "동 여"),
    best.replace("동 남", "순 남"),
    best.replace("재학", "휴학"),
    best.replace("학사과정", "석사과정"),
  ])
    assert.ok(check({}, other).issue, other);
  assert.ok(check({}, best, text.replace("동 남", "동남")).issue);
});

test("약한 배치 판독에서 받침이 빠져도 네 이름 칸과 세 본문 및 학번이 일치해야 한다", () => {
  const id = "2016123456";
  const page = portal
    .replace("4학기", "4학년")
    .replace("홍길동 남", "홍 길동 _ 남");
  const sparse = page
    .replace("홍 길동 _ 남", "호 기 동\n나")
    .replace("\n과정", "\n[정");
  const cell = portalRead("홍 길동", "길동", 82);
  const check = (patch = {}, best = page, layout = sparse) =>
    verifyPortal(
      {
        ...portalRead(page),
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("호기동", "호기동", 81),
          nameCell: [cell, cell],
          nameWide: [portalRead("홍길동"), portalRead("홍 길 동")],
          digits: portalRead(id),
          original: portalRead(id, id, 63),
          status: portalRead("재학"),
          ...patch,
        },
      },
      portalRead(page),
      portalRead(layout, "호", 81),
      portalRead(best),
    );
  assert.deepEqual(check(), { issue: "", checkNumber: id });
  assert.ok(check({}, page, sparse.replace("호 기 동", "김 가 상")).issue);
  for (const patch of [
    { name: portalRead("호기동") },
    { name: portalRead("호가동", "호가동", 81) },
    { nameCell: [cell, portalRead("홍길순")] },
    { original: portalRead("2016123457") },
  ])
    assert.ok(check(patch).issue);
  for (const other of [
    page.replace("홍 길동", "홍 길순"),
    page.replace(id, "2016123457"),
    page.replace("재학", "휴학"),
    page.replace("경영학과(경영)", "국어국문학과"),
  ])
    assert.ok(check({}, other).issue);
  assert.ok(check({}, page, sparse.replace("경영학과(경영)", "수학과")).issue);
});
test("기본정보 없이 학적정보가 남은 모바일은 두 본문과 이름 칸, 학번, 학적을 대조한다", () => {
  const page =
    "학사행정\n학적 > 학 적 정보\n홍 길 동 _ 남\nHONG,GILDONG\n~ 2016123456\n4 학 년 재학\n개인정보변경\n학과/전공\n글로벌학부 영미학전공\n과정\n학사과정";
  const noisy = page
    .replace("~ 20", "취 20")
    .replace("4 학 년 재학\n", "__ 애 4 학 년 _ 재학\n$ 숭 ㅣ] [< ");
  const q = {
    ...student,
    details: { ...student.details, department: "영미학전공" },
  };
  const check = (best = noisy, patch = {}, other = page, task = q) =>
    verifyPortal(
      {
        ...portalRead(page),
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("으즈허", "으즈허", 0),
          nameWide: [portalRead("홍 길 동"), portalRead("홍길동")],
          digits: portalRead("2016123456"),
          original: portalRead("12016123456"),
          status: portalRead("재학"),
          ...patch,
        },
      },
      portalRead(other),
      portalRead(page),
      best ? portalRead(best) : undefined,
      task,
    );
  const ok = { issue: "", checkNumber: "2016123456" };
  assert.deepEqual(check(), ok);
  assert.deepEqual(check(page), ok);
  assert.ok(check("").issue);
  for (const [from, to] of [
    ["홍 길 동", "홍 길 순"],
    ["홍 길 동", "홍 길 동 수"],
    ["2016123456", "2016123457"],
    ["학 적 정보", ""],
    ["4 학 년", "3학년"],
    ["재학", "휴학"],
    ["재학", "미재학"],
    ["재학", "졸업"],
    ["개인정보변경", ""],
    ["영미학전공", "한국학전공"],
    ["학사과정", ""],
    ["학사과정", "석사과정"],
  ])
    assert.ok(check(page.replace(from, to)).issue, from + to);
  for (const other of [
    page + "\n2016123457",
    page + "\n2016123456",
    page.replace("홍 길 동", "김 가 상"),
    page + "\n" + page,
  ])
    assert.ok(check(noisy, {}, other).issue);
  for (const patch of [
    { nameWide: undefined },
    { name: portalRead("김가상") },
    { digits: portalRead("2016123457") },
    { digits: portalRead("2016123456", "2016123456", 65) },
    { nameWide: [portalRead("홍길동"), portalRead("홍길순")] },
    { status: portalRead("휴학") },
    { desktop: true },
  ])
    assert.ok(check(noisy, patch).issue);
  assert.ok(check(noisy, {}, page, { ...q, duplicate: true }).issue);
  for (const details of [
    { conflict: true },
    { department: "경영학과" },
    { name: "김가상" },
  ])
    assert.ok(
      check(noisy, {}, page, { ...q, details: { ...q.details, ...details } })
        .issue,
    );
});

test("제목이 잘린 모바일 학적정보는 두 모델이 같은 프로필 전체를 읽어야 합니다", () => {
  const crop =
    "홍 길 동 _ 남\nHONG,GILDONG\n2016123456\n2 학 년 재학\n.> 개인정보변경\n학과/전공\n디스플레이-반도체물리학부 반도체물리전공\n과정\n학사과정";
  const q = {
    ...student,
    details: { ...student.details, department: "디스플레이 반도체 물리학부" },
  };
  const a = portalRead(crop, "2016123456", 87);
  const b = portalRead(crop.replace("-", "."), "2016123456", 74);
  const ok = { issue: "", checkNumber: "2016123456" };
  const check = (best, other = a, task = q) =>
    verifyPortal(a, a, other, best, task);
  assert.deepEqual(check(b), ok);
  assert.deepEqual(
    check(b, a, {
      ...q,
      details: { ...q.details, department: "반도체물리전공" },
    }),
    ok,
  );
  assert.ok(check(undefined).issue);
  for (const [key, value] of [
    ["홍 길 동", "홍 길 순"],
    ["홍 길 동", "홍 길 동 수"],
    ["2016123456", "2016123457"],
    ["2 학 년", ""],
    ["재학", "휴학"],
    ["재학", "졸업"],
    ["재학", "미재학"],
    ["재학", "재학예정"],
    ["반도체물리전공", "디스플레이융합전공"],
    ["개인정보변경", ""],
    ["학과/전공", ""],
    ["학사과정", ""],
    ["학사과정", "석사과정"],
  ])
    assert.ok(check(portalRead(crop.replace(key, value))).issue, key + value);
  for (const bad of [
    crop.replace("2016123456", "2016123457"),
    crop.replace("재학", "휴학"),
    crop + "\n2016123456",
    crop + "\n대학원",
    crop + "\n사용자 정보",
    crop + "\n" + crop,
  ])
    assert.ok(check(b, portalRead(bad)).issue);
  for (const details of [
    { name: "홍길" },
    { department: "경영학과" },
    { role: "alumni" },
    { known: false },
    { conflict: true },
  ])
    assert.ok(
      check(b, a, { ...q, details: { ...q.details, ...details } }).issue,
    );
  assert.ok(check(b, a, { ...q, duplicate: true }).issue);
  const badge = portalRead(
    crop.replace("년 재학", "년 _ 재학"),
    "2016123456",
    86,
  );
  const suffix = portalRead(crop.replace("_ 남", "님"), "2016123456", 54);
  assert.deepEqual(verifyPortal(badge, a, b, suffix, q), ok);
  assert.ok(verifyPortal(suffix, a, b, suffix, q).issue);
  assert.ok(check(portalRead(crop.replace("동 _ 남", "동님"))).issue);
  assert.ok(check(portalRead(crop, "2016123456", 49)).issue);
  const weak = portalRead(crop, "재학", 60);
  assert.ok(verifyPortal(weak, a, b, suffix, q).issue);
  assert.ok(verifyPortal(weak, weak, weak, weak, q).issue);
  const layout = {
    grade: "2학년",
    desktop: false,
    name: portalRead("홍길동"),
    digits: portalRead("2016123456"),
    original: portalRead("2016123456"),
    status: portalRead("재학"),
  };
  const spatial = (change) =>
    verifyPortal({ ...a, portal: { ...layout, ...change } }, a, a, b, q);
  assert.deepEqual(spatial({}), ok);
  assert.ok(spatial({ digits: portalRead("2016123457") }).issue);
  assert.ok(spatial({ name: portalRead("홍길순") }).issue);
  assert.ok(spatial({ status: portalRead("졸업") }).issue);
});
test("KUPID 학적·성명·학과·학번을 확인하고 대학원은 제외합니다", () => {
  const ok = { issue: "", checkNumber: "2016123456" };
  const check = (text) => verifyPortal(portalRead(text));
  for (const status of [
    "재학",
    "휴학",
    "수료",
    "초과학기",
    "졸업유예",
    "학사학위취득유예",
  ])
    assert.deepEqual(check(portal.replace("재학", status)), ok);
  assert.deepEqual(
    check(
      portal
        .replace("홍길동 남", "홍 길 동")
        .replace("4학기 재학", "4 학 기\n재 학"),
    ),
    ok,
  );
  for (const [key, value] of [
    ["학사과정", "대학원 석·박사통합과정"],
    ["학사과정", "석사과정"],
    ["학적정보", "사용자 정보"],
    ["재학", "졸업"],
    ["재학", "제적"],
    ["재학", "졸업예정"],
    ["홍길동", "홍길동수"],
    ["경영학과", "국어국문학과"],
    ["2016123456", ""],
    ["2016123456", "20161*****"],
    ["학사행정", ""],
    ["기본정보", ""],
  ])
    assert.ok(check(portal.replace(key, value)).issue, key + " " + value);
  for (const text of [
    "고려대학교 재학증명서 성명 홍길동 학번 2016123456 경영학과",
    "졸업증명서",
    "학적정보",
  ])
    assert.ok(check(text).issue);
  const input = portalRead(portal);
  assert.ok(
    verifyPortal(input, portalRead(portal.replace("재학", "휴학"))).issue,
  );
  assert.ok(
    verifyPortal(input, portalRead(portal.replace("학사과정", "박사과정")))
      .issue,
  );
  assert.ok(
    verifyPortal(input, portalRead(portal.replace("2016123456", "2016123457")))
      .issue,
  );
  assert.ok(verifyPortal(input, { ...input, scores: [] }).issue);
  for (const overrides of [
    { known: false },
    { conflict: true },
    { role: "alumni" },
  ])
    assert.ok(
      verifyPortal(input, input, input, undefined, {
        ...student,
        details: { ...student.details, ...overrides },
      }).issue,
    );
  assert.ok(screen({ ...student, duplicate: true }, [input]).issue);
});
test("KUPID 학번 아래 별도 학적 줄과 괄호 안 전공을 각각 대조합니다", () => {
  const text = portal
    .replace("4학기 재학", "4\n학키?\n재학")
    .replace("경영학과(경영)", "예술학과(시각디자인전공)");
  const check = (department, input = portalRead(text)) =>
    verifyPortal(input, input, input, undefined, {
      ...student,
      details: { ...student.details, department },
    });
  for (const department of [
    "예술학과",
    "예술",
    "시각디자인전공",
    "시각디자인",
    "예술학과(시각디자인전공)",
  ])
    assert.equal(check(department).issue, "");
  for (const partial of ["시각", "디자인", "예술디자인"])
    assert.match(check(partial).issue, /학과/);
  assert.match(check("예술", portalRead(text, "재학", 81)).issue, /학적상태/);
  assert.match(
    check("예술", portalRead(text.replace("재학", "미재학"))).issue,
    /학적/,
  );
  assert.match(
    check("예술", portalRead(text.replace("재학", "개인정보변경\n재학"))).issue,
    /학적상태/,
  );
  assert.match(
    check("예술", portalRead(text.replace("재학", "휴학\n재학"))).issue,
    /상태 불일치/,
  );
});
test("KUPID 기본정보와 이름이 같은 줄이거나 과정 뒤에 지도교수가 있어도 대조합니다", () => {
  const check = (text) => verifyPortal(portalRead(text));
  const inline = portal.replace("기본정보\n", "기본정보 ");
  const ok = { issue: "", checkNumber: "2016123456" };
  assert.deepEqual(check(inline), ok);
  assert.deepEqual(check(portal + "\n지도교수"), ok);
  assert.deepEqual(check(inline + "\n지도교수"), ok);
  assert.match(check(inline.replace("홍길동", "홍길순")).issue, /성명/);
  assert.match(check(inline.replace("홍길동", "홍길동수")).issue, /성명/);
  assert.ok(check(inline.replace("학사과정", "학사과정외")).issue);
  assert.ok(check(inline + "\n지도교수\n대학원").issue);
  const major = portalRead(
    portal.replace("경영학과(경영)", "경영학부(경영학과)"),
  );
  assert.deepEqual(verifyPortal(major), ok);
});
test("KUPID 추가 개인정보 유무와 무관하게 학적만 심사합니다", () => {
  const clean = portalRead(portal);
  for (const suffix of [
    "",
    "******-*******",
    "991332-*******",
    "991332 •••••••",
  ]) {
    const input = portalRead(
      portal + "\n주민등록번호\n" + suffix + "\n지도교수",
    );
    assert.deepEqual(verifyPortal(input), {
      issue: "",
      checkNumber: "2016123456",
    });
  }
  for (const value of [
    "991332-1234567",
    "991332 1234567",
    "９９１３３２－１２３４５６７",
    "991332\n– 1234567",
  ]) {
    const exposed = portalRead(portal + "\n주민등록번호\n" + value);
    assert.equal(verifyPortal(clean, clean, exposed).issue, "");
    assert.equal(verifyPortal(clean, clean, clean, exposed).issue, "");
    assert.equal(
      verifyPortal(portalRead(portal + "\n계좌번호 " + value)).issue,
      "",
    );
  }
  const grad = portalRead(
    portal.replace("학사과정", "대학원 석·박사통합과정") +
      "\n주민등록번호\n991332-*******",
  );
  assert.match(verifyPortal(grad).issue, /^대학원 과정/);
});
test("KUPID의 이름만 두 모델 합의 시 80점, 학번과 과정 등은 88점", () => {
  const low = portalRead(portal, "홍길동", 86);
  const read = (score) => portalRead(portal, "홍길동", score);
  assert.deepEqual(verifyPortal(low), {
    issue: "KUPID 확인 필요 · 이름(86점)",
    checkNumber: "2016123456",
  });
  assert.equal(verifyPortal(low, low, low, read(80)).issue, "");
  assert.ok(verifyPortal(low, low, low, read(79.99)).issue);
  assert.ok(
    verifyPortal(low, low, low, portalRead(portal.replace("홍길동", "홍길순")))
      .issue,
  );
  for (const key of [
    "학사과정",
    "2016123456",
    "재학",
    "경영학과(경영)",
    "학적정보",
  ])
    assert.ok(verifyPortal(portalRead(portal, key, 87)).issue);
});

test("과정이 잘리면 학번 다음 학년·학기 옆의 재학만 인정합니다", () => {
  const check = (text) => verifyPortal(portalRead(text));
  for (const cropped of [
    portal.replace("학사과정", ""),
    portal.split("\n과정")[0],
  ]) {
    assert.deepEqual(check(cropped), { issue: "", checkNumber: "2016123456" });
    for (const other of ["휴학", "수료", "졸업", "미재학", "재학예정", ""])
      assert.ok(check(cropped.replace("재학", other)).issue);
    assert.ok(check(cropped.replace("4학기 ", "")).issue);
    assert.ok(check(cropped.replace("경영학과", "법학과")).issue);
    assert.ok(check(cropped.replace("홍길동", "김가상")).issue);
    assert.ok(check("대학원 " + cropped).issue);
    assert.ok(verifyPortal(portalRead(cropped, "재학", 79)).issue);
  }
});

test("학년 옆 상태를 확인하고 PC 좌우 배치와 모바일 제목 생략을 구분합니다", () => {
  const program = "학과/전공 경영학과(경영) 과정 학사과정";
  const layout = {
    desktop: true,
    grade: "1학년",
    name: portalRead("홍길동"),
    status: portalRead("재학"),
    digits: portalRead("2016123456"),
    original: portalRead("20161234566", "20161234566", 45),
    program: portalRead(program),
  };
  const pc =
    "홍길동 남 " +
    program +
    "\n2016123456 주민등록번호\n1학년 재학\n개인정보변경";
  const mobile = portal.replace("기본정보\n", "").replace("4학기", "1학년");
  const check = (o = {}, text = pc, third = text) =>
    screen(student, [
      {
        ...portalRead(text),
        variants: [portalRead(text), portalRead(third)],
        portal: { ...layout, ...o },
      },
    ]);
  const ok = { issue: "", checkNumber: "2016123456" };
  const blank = pc + "\n입학사항 졸업년도/학기 - 졸업일자 -";
  for (const cropped of [
    program.replace("학사과정", ""),
    program.split(" 과정")[0],
  ]) {
    const body =
      pc.replace(program, cropped) + "\n졸업년도/학기 - 휴복학내역 일반휴학";
    const row = { program: portalRead(cropped) };
    assert.deepEqual(check(row, body), ok);
    assert.ok(check(row, body + " 석사과정").issue);
    assert.ok(check({ ...row, grade: "" }, body).issue);
    assert.ok(
      check(
        { ...row, status: portalRead("휴학") },
        body.replace("재학", "휴학"),
      ).issue,
    );
  }
  assert.deepEqual(check(), ok);
  assert.deepEqual(check({}, blank, blank.replaceAll("-", "")), ok);
  assert.deepEqual(check({}, blank, blank.replaceAll("-", "ㅡ")), ok);
  assert.deepEqual(check({}, blank, pc + " 입학사항 졸업일자 -"), ok);
  assert.deepEqual(check({}, blank, pc + " 졸업일자 2025-03-01"), ok);
  assert.deepEqual(
    check({}, pc, pc.replace("학과/전공", "학과/전공 학과/전공")),
    ok,
  );
  assert.ok(
    check({}, pc, pc + " 2016123456 1학년 재학 2016123457 1학년 재학").issue,
  );
  assert.deepEqual(check({ desktop: false, program: undefined }, mobile), ok);
  assert.ok(check({ desktop: false }, pc).issue);
  assert.deepEqual(check({}, blank, blank + " 2025-03-01"), ok);
  assert.ok(check({}, blank, blank.replace("재학", "졸업")).issue);
  assert.ok(check({}, pc, pc.replace("재학", "휴학")).issue);
  assert.ok(check({}, pc, pc.replace("학사과정", "대학원 석사과정")).issue);
  assert.ok(check({}, pc.replace("개인정보변경", "")).issue);
  for (const invalid of [
    { name: portalRead("홍길순") },
    { name: undefined },
    { status: portalRead("졸업") },
    { status: portalRead("재학", "재학", 73) },
    { original: portalRead("2016123457") },
    { digits: portalRead("20161") },
    { program: portalRead(program.replace("경영학과", "영어영문학과")) },
    { program: portalRead(program.replace("학사과정", "석사과정")) },
    { program: undefined },
    { grade: "" },
  ])
    assert.ok(check(invalid).issue);
});

test("모바일에서 긴 학과명을 한 번은 정확히 읽고 같은 한 글자만 불확실한 경우", () => {
  const department = "가상대학경영학부";
  const read = (word, confidence) =>
    portalRead(
      portal
        .replace("기본정보\n", "")
        .replace("4학기", "1학년")
        .replace("경영학과(경영)", "가상대학 " + word + " 영학부"),
      word,
      confidence,
    );
  const layout = {
    desktop: false,
    grade: "1학년",
    name: portalRead("홍길동"),
    status: portalRead("재학"),
    digits: portalRead("2016123456"),
    original: portalRead("2016123456"),
  };
  const check = (a, b, c) =>
    screen({ ...student, details: { ...student.details, department } }, [
      { ...a, variants: [b, c], portal: layout },
    ]);
  const correct = read("경", 32),
    uncertain = read("겅", 39);
  assert.equal(check(correct, uncertain, uncertain).issue, "");
  assert.match(check(uncertain, uncertain, uncertain).issue, /학과/);
  assert.match(check(correct, uncertain, read("겅", 94)).issue, /학과/);
  assert.match(check(correct, uncertain, read("경영", 35)).issue, /학과/);
});

test("학부와 전공을 함께 입력하거나 단과대학이 포함된 학과명은 전체 단위로 비교합니다", () => {
  const check = (value, department) => {
    const r = portalRead(portal.replace("경영학과(경영)", value));
    return verifyPortal(r, r, r, undefined, {
      ...student,
      details: { ...student.details, department },
    }).issue;
  };
  assert.equal(check("예술학부(시각디자인)", "예술학부 시각디자인"), "");
  assert.equal(check("예술학부", "가상예술대학 예술학부"), "");
  assert.equal(check("미래융합학부(가상과학)", "미래융합학부 가상과학과"), "");
  assert.match(check("예술학부(시각디자인)", "예술학부 산업디자인"), /학과/);
  assert.match(check("예술학부", "가상예술대학 체육학부"), /학과/);
});

test("모든 학과에서 과·학과·전공·학부 표기와 괄호만 달라도 대조합니다", () => {
  const check = (value, department) => {
    const r = portalRead(portal.replace("경영학과(경영)", value));
    return verifyPortal(r, r, r, undefined, {
      ...student,
      details: { ...student.details, department },
    }).issue;
  };
  for (const [proof, input] of [
    ["가상학부 체육과학전공", "가상학부 체육과학과"],
    ["가상학부(체육과학전공)", "체육과학과"],
    ["가상학부 체육과학전공", "가상학부"],
    ["가상학부 체육과학전공", "체육과학"],
    ["컴퓨터공학과", "컴퓨터공학전공"],
    ["경영학부", "경영학과"],
    ["산업디자인전공", "산업디자인과"],
    ["예술학부(디자인학과)", "예술학부 디자인전공"],
  ])
    assert.equal(check(proof, input), "");
  for (const invalid of [
    "다른학부 체육과학과",
    "가상학부 물리학과",
    "체육",
    "과학과",
    "전공",
  ])
    assert.ok(check("가상학부 체육과학전공", invalid));
});

test("학년 화면의 80점대 이름은 두 번째 모델의 성명 전체와 같은 학번이 필요합니다", () => {
  const department = "예술·디자인학부 시각디자인전공";
  const q = { ...student, details: { ...student.details, department } };
  const text = portal
    .replace("4학기", "2학년")
    .replace("경영학과(경영)", department.replace("·", "."));
  const best = text
    .replace("홍길동 남", "홍 길 동 _ 남\nOTHER")
    .replace("2016123456", "ㅁ 2016123456|");
  const layout = {
    desktop: false,
    grade: "2학년",
    name: portalRead("홍길동", "홍길동", 84),
    status: portalRead("재학"),
    digits: portalRead("2016123456"),
    original: portalRead("2016123456"),
  };
  const check = (academicBest, overrides = {}, page = text) =>
    screen(q, [
      {
        ...portalRead(page),
        variants: [portalRead(page), portalRead(page)],
        portal: { ...layout, ...overrides },
        academicBest,
      },
    ]);
  const ok = { issue: "", checkNumber: "2016123456" };
  assert.deepEqual(check(portalRead(best)), ok);
  assert.deepEqual(
    check(portalRead(best), { name: portalRead("홍길동", "홍길동", 80) }),
    ok,
  );
  assert.match(check(undefined).issue, /이름/);
  assert.match(
    check(portalRead(best), { name: portalRead("홍길동", "홍길동", 79) }).issue,
    /이름/,
  );
  assert.match(
    check(portalRead(best), { name: portalRead("홍길순") }).issue,
    /성명/,
  );
  assert.match(check(portalRead(text, "홍길동", 79)).issue, /이름/);
  for (const bad of [
    best.replace("길", "준"),
    best.replace("동", "동희"),
    best.replace("기본정보", "연락처"),
    best.replace("2016123456", "2016123457"),
    best.replace("2016123456", "20161234560"),
    best.replace("OTHER", "2016123457"),
  ])
    assert.ok(check(portalRead(bad)).issue);
  for (const dot of ["ㆍ", "•", "・", "·"]) {
    const page = text.replace(".", dot);
    assert.deepEqual(check(portalRead(page), {}, page), ok);
    const semester = portalRead(page.replace("2학년", "4학기"));
    assert.equal(
      verifyPortal(semester, semester, semester, undefined, q).issue,
      "",
    );
  }
  const different = text.replace("시각", "산업");
  assert.match(check(portalRead(different), {}, different).issue, /학과/);
});

test("KUPID 제목·버튼이 일부 잘려도 고유 배치와 신원·과정은 대조합니다", () => {
  const mobile = portal.replace("4학기", "2학년");
  const layout = {
    grade: "2학년",
    desktop: false,
    name: portalRead("홍길동"),
    digits: portalRead("2016123456"),
    original: portalRead("2016123456"),
    status: portalRead("재학"),
  };
  function check(text, change = {}, best = text, other = text) {
    return screen(student, [
      {
        ...portalRead(text),
        variants: [portalRead(text), portalRead(other)],
        academicBest: portalRead(best),
        portal: { ...layout, ...change },
      },
    ]).issue;
  }
  const cropped = mobile.slice(mobile.indexOf("학적정보"));
  assert.equal(check(cropped), "");
  assert.equal(check(mobile.replace("개인정보변경", "")), "");
  assert.ok(check(cropped.replace("개인정보변경", "")));
  assert.ok(check(cropped.replace("학적정보", "")));
  assert.ok(check(cropped.replace("학사과정", "석사과정")));
  assert.ok(check(cropped, { digits: portalRead("2016123457") }));
  assert.equal(
    check(cropped.replace("2학년", "4학기"), { grade: "4학기" }),
    "",
  );
  for (const tail of [
    "졸업일자 -",
    "졸업년도/학기 – 졸업일자 : -",
    "졸업일자",
  ]) {
    assert.equal(check(mobile + "\n" + tail), "");
    assert.equal(verifyPortal(portalRead(portal + "\n" + tail)).issue, "");
  }
  for (const tail of [
    "졸업일자 2025-02-01",
    "졸업년도/학기 2025 / 1 졸업일자 -",
    "졸업",
    "졸업일자 -\n2024.02.01",
  ]) {
    assert.equal(
      check(mobile + "\n졸업일자 -", {}, mobile, mobile + "\n" + tail),
      "",
    );
  }
  const fused = mobile.replace("홍길동 남", "홍길동남");
  const merged = { name: portalRead("홍길동남") };
  assert.equal(check(fused, merged, mobile), "");
  assert.ok(check(fused, merged));
  assert.ok(check(fused, merged, mobile.replace("홍길동", "홍길순")));
  assert.ok(check(fused, merged, mobile.replace("2016123456", "2016123457")));
  assert.ok(check(fused, { name: portalRead("홍길동수") }, mobile));
  assert.equal(verifyPortal(portalRead(fused), portalRead(mobile)).issue, "");
  assert.ok(verifyPortal(portalRead(fused)).issue);
});

test("졸업증명서와 KUPID의 학과·전공 표기를 통일하고 부분 문자열은 제외합니다", () => {
  const grad = (department, field) => {
    const r = portalRead(
      "고려대학교 졸업증명서\n성명 홍길동\n" + field + "\n입학일자 2020년",
    );
    return verifyPortal(r, r, r, undefined, {
      kind: "verify",
      details: { role: "alumni", name: "홍길동", department },
    }).issue;
  };
  for (const sep of [
    "·",
    ".",
    "ㆍ",
    "/",
    "／",
    "",
    "-",
    " - ",
    "‐",
    "‑",
    "–",
    "—",
    "−",
    "－",
    "∙",
    "⋅",
  ]) {
    const field = "예술" + sep + "문화학부 시각디자인전공";
    const text = portalRead(portal.replace("경영학과(경영)", field));
    for (const department of [
      "예술문화학부",
      "예술·문화학부",
      "예술-문화학부",
      "시각디자인학과",
      "시각디자인",
    ]) {
      assert.equal(grad(department, "소 속 가상대학 " + field), "");
      assert.equal(
        verifyPortal(text, text, text, undefined, {
          ...student,
          details: { ...student.details, department },
        }).issue,
        "",
      );
    }
    for (const bad of [
      "디자인",
      "시각",
      "예술",
      "문화학부",
      "시각예술학과",
      "다른학부 시각디자인전공",
    ])
      assert.ok(grad(bad, "소속 가상대학 " + field));
  }
  assert.equal(grad("가상학과", "제 1 전 공 가상 [가상학사]"), "");
  assert.ok(grad("경영학과", "소속 국제경영학과"));
  assert.ok(grad("경영학과", "소속 시각디자인전공\n담당자 경영학과"));
});

test("상단 시계가 함께 찍혀도 촬영일 옆 시각만 사용하고 모호하면 보류합니다", () => {
  const check = (t) => screen({ kind: "attendance" }, [scan(t)]).issue;
  const tag = "총학생회 행사 고려대학교 세종캠퍼스 테니스장 촬영 ";
  const t = "2026년 12월 27일 (일) 오전 9:00";
  assert.equal(check("08:30 LTE 50%\n" + tag + t), "");
  assert.equal(check("10:12 " + tag + "2026.12.27 10:00"), "");
  assert.equal(check("14:00\n" + tag + "2026.12.28 06:00"), "");
  for (const bad of [
    "10:00\n" + tag + "2026.12.27 08:59",
    "10:00\n" + tag + "2026.12.27",
    "10:00\n" + tag + "2026.12.28 06:01",
    "10:00\n" + tag + t + " 11:00",
    "10:00\n" + tag + t + " 2025.12.27",
    tag + "08:00\n" + t,
    "10:00\n" + tag + "12월 27일 12:30",
    "10:00\n" + tag.replace("테니스장", "") + t,
  ])
    assert.ok(check(bad), bad);
});

test("결제총액과 환불 규정 제목을 인식하고 실제 환불·취소는 계속 보류합니다", () => {
  const leg = {
    route: "서울 → 조치원",
    method: "기차",
    paidAt: "2026-12-26T12:00",
    won: 12000,
  };
  const text =
    "기차 서울 조치원 결제일 2026.12.26 승차일 2026.12.27 이용완료 결제총액 12,000원 승인번호 123456";
  const check = (t) =>
    screen({ kind: "request", details: { status: "REVIEW", legs: [leg] } }, [
      scan(t),
    ]).issue;
  for (const header of [
    "환불규정",
    "환불 규정 안내",
    "취소 및 환불 안내",
    "환불 정책 보기",
    "취소/환불 규정",
    "취소 규정 >",
  ]) {
    assert.equal(check(text + " " + header), "");
    assert.equal(
      check(text.replace("결제총액", "총 결제액") + "\n" + header),
      "",
    );
    for (const bad of [
      "환불 완료",
      "부분환불",
      "취소완료",
      "승인 취소",
      "환불금액 5,000원",
      "반환 완료",
      "환불 예정",
      "취소 요청",
      "결제 취소 안내",
      "전액 환불 안내",
      "부분 환불 안내",
      "환불 안내 3,000원",
    ])
      assert.ok(check(text + "\n" + header + "\n" + bad), bad);
  }
  for (const t of [
    text.replace("12,", "11,"),
    text.replace("이용완료", ""),
    text.replace(" 승인번호 123456", ""),
    text + " 결제금액 12000원",
    text.replace("서울", "부산"),
  ])
    assert.ok(check(t + " 환불규정"));
});

test("PC와 모바일 모두 학년 옆 상태만 대조하고 졸업 내역을 무시합니다", () => {
  for (const status of [
    "재학",
    "휴학",
    "수료",
    "초과학기",
    "졸업유예",
    "학사학위취득유예",
    "졸업",
    "제적",
    "자퇴",
    "미재학",
    "졸업예정",
    "",
  ]) {
    const eligible = [
      "재학",
      "휴학",
      "수료",
      "초과학기",
      "졸업유예",
      "학사학위취득유예",
    ].includes(status);
    const program = "학과/전공 경영학과(경영) 과정 학사과정";
    const tail = "\n입학사항 졸업년도/학기 2025/1 졸업일자 2025.02.25 휴학연한";
    const text = portal.replace("재학", status) + tail;
    assert.equal(!verifyPortal(portalRead(text)).issue, eligible, status);
    const pc = portalRead(
      "기본정보\n홍길동 남 " +
        program +
        "\n2016123456\n2학년 " +
        status +
        "\n개인정보변경" +
        tail,
    );
    const layout = {
      desktop: true,
      grade: "2학년",
      name: portalRead("홍길동"),
      digits: portalRead("2016123456"),
      original: portalRead("2016123456"),
      status: portalRead(status || "알수없음"),
      program: portalRead(program),
      monitor: pc,
    };
    assert.equal(
      !screen(student, [{ ...pc, variants: [pc, pc], portal: layout }]).issue,
      eligible,
      status,
    );
  }
});
test("학번 칸이 선명하고 두 본문 모델도 같은 학번을 읽은 경우에만 약한 오독을 보정합니다", () => {
  const text = portal.replace("4학기", "1학년");
  const id = "2016123456",
    wrong = "2016123457";
  const row = portalRead(text, id, 77);
  const weak = portalRead(text.replace(id, wrong), wrong, 53);
  const layout = {
    desktop: false,
    grade: "1학년",
    name: portalRead("홍길동"),
    digits: portalRead(id),
    original: portalRead(wrong, wrong, 53),
    status: portalRead("재학"),
  };
  const check = (patch = {}, best = row, primary = row, other = weak) =>
    screen(student, [
      {
        ...primary,
        variants: [primary, other],
        academicBest: best,
        portal: { ...layout, ...patch },
      },
    ]);
  const separated = portalRead(text.replace("1학년", "◆ 1학년"), id, 62);
  assert.deepEqual(
    check({ original: portalRead(wrong, wrong, 74) }, separated),
    { issue: "", checkNumber: id },
  );
  assert.ok(check({}, portalRead(text.replace(id, id + "0"))).issue);
  assert.ok(check({}, portalRead(text.replace(id, "계좌번호 " + id))).issue);
  assert.deepEqual(check(), { issue: "", checkNumber: id });
  assert.ok(check({ original: portalRead(wrong) }).issue);
  assert.ok(check({ digits: portalRead(id, id, 81) }).issue);
  assert.ok(check({}, weak).issue);
  assert.ok(check({}, row, weak).issue);
  assert.ok(check({}, row, row, portalRead(text.replace(id, wrong))).issue);
  assert.ok(check({}, portalRead(text.replace("홍길동", "홍길순"))).issue);
});
test("제목이 잘린 KUPID 모바일은 이름 칸과 본문 학번 및 전용 배치가 모두 필요합니다", () => {
  const page = portal
    .slice(portal.indexOf("기본정보"))
    .replace("4학기", "3학년");
  const pair = [portalRead("홍길동"), portalRead("홍길동")];
  const verify = (extra = {}, text = page) =>
    screen(student, [
      {
        ...portalRead(text),
        variants: [portalRead(text), portalRead(text)],
        portal: {
          desktop: false,
          grade: "3학년",
          name: portalRead("홍길돈"),
          nameCell: pair,
          status: portalRead("재학"),
          digits: portalRead("2016123456"),
          original: portalRead("2016123456"),
          ...extra,
        },
      },
    ]);
  assert.deepEqual(verify(), { issue: "", checkNumber: "2016123456" });
  assert.deepEqual(verify({ nameCell: undefined, nameWide: pair }), verify());
  assert.deepEqual(
    verify({ nameWide: pair }, page.replace("홍길동 남", "*~ 남")),
    verify(),
  );
  assert.ok(
    verify({ nameWide: pair }, page.replace("홍길동 남", "홍길순 남")).issue,
  );
  assert.ok(
    verify({ nameWide: pair }, page.replace("2016123456", "2016123457")).issue,
  );
  assert.ok(
    verify({ nameCell: undefined, nameWide: [pair[0], portalRead("홍길순")] })
      .issue,
  );
  for (const patch of [
    { nameCell: undefined },
    { nameCell: [pair[0], portalRead("홍길돈")] },
    { nameCell: [pair[0], portalRead("홍길동", "홍길동", 76)] },
    { name: portalRead("홍길동수") },
    { digits: portalRead("2016123457") },
  ])
    assert.ok(verify(patch).issue);
  for (const [k, v] of [
    ["홍길동", "홍길순"],
    ["홍길동", "홍길동수"],
    ["2016123456", "2016123457"],
    ["학사과정", "대학원"],
    ["개인정보변경", ""],
    ["경영학과(경영)", "국문학과"],
  ])
    assert.ok(verify({}, page.replace(k, v)).issue);
});

test("워터마크 보정 후에도 모든 이름 칸과 보정 본문을 대조하고 원본의 거부 사유를 유지합니다", () => {
  const q = {
    kind: "verify",
    details: { role: "alumni", name: "홍길동", department: "경영학과" },
  };
  const r = portalRead("고려대학교");
  const pair = [portalRead("홍길동"), portalRead("홍길동")];
  const row = [portalRead("성명 홍길돈"), portalRead("성명 홍길돈")];
  const verify = (change = {}, page = "홍길동\n경영학과", original = r) =>
    screen(q, [
      {
        ...original,
        variants: [r, r],
        certificateRows: [portalRead("졸업증명서"), portalRead(page)],
        focus: { row, word: pair, normal: pair, value: pair, ...change },
      },
    ]);
  assert.equal(verify().issue, "");
  for (const field of ["value", "word", "normal"])
    assert.ok(verify({ [field]: [pair[0], portalRead("홍길순")] }).issue);
  for (const v of ["이름 홍길순", "성명 홍길동수", "발급취소", "재학증명서"])
    assert.ok(verify({}, undefined, portalRead(v)).issue);
  assert.equal(verify({}, "경영학과").issue, "");
  assert.ok(verify({ row: undefined }, "경영학과").issue);
  assert.ok(verify({}, "홍길동수\n경영학과").issue);
  assert.ok(verify({ row: [row[0], portalRead("성명 홍길동수")] }).issue);
});

test("모바일 이름 영역 오독은 두 모델의 두 범위와 본문이 모두 일치할 때만 보정합니다", () => {
  const text = portal.replace("4학기", "2학년");
  const row = portalRead(text),
    pair = [portalRead("홍길동"), portalRead("홍길동")];
  const check = (patch = {}, best = row, variant = row) =>
    screen(student, [
      {
        ...row,
        variants: [row, variant],
        academicBest: best,
        portal: {
          desktop: false,
          grade: "2학년",
          name: portalRead("홍기준"),
          nameCell: pair,
          nameWide: pair,
          digits: portalRead("2016123456"),
          original: portalRead("2016123456"),
          status: portalRead("재학"),
          ...patch,
        },
      },
    ]);
  assert.deepEqual(check(), { issue: "", checkNumber: "2016123456" });
  assert.match(check({ nameWide: undefined }).issue, /이름 칸과 본문 대조/);
  assert.ok(check({ nameCell: [pair[0], portalRead("홍기준")] }).issue);
  assert.ok(check({ name: portalRead("홍길동수") }).issue);
  assert.ok(check({ original: portalRead("2016123457") }).issue);
  assert.ok(check({}, portalRead(text.replace("홍길동", "미확인"))).issue);
  assert.ok(check({}, row, portalRead(text.replace("홍길동", "홍길순"))).issue);
  assert.ok(
    check({}, row, portalRead(text.replace("학사과정", "대학원 석사과정")))
      .issue,
  );
});

test("모바일 이름 줄이 짧게 읽혀도 두 모델이 두 영역에서 이름 전체를 확인해야 합니다", () => {
  const page = portal
    .replace("4학기", "1학년")
    .replace("홍길동 남", "홍긴\nHONG,GILDONG");
  const pair = [portalRead("홍길동"), portalRead("홍길동")];
  const verify = (patch = {}, text = page) => {
    const row = portalRead(text, "홍긴", 45);
    return screen(student, [
      {
        ...row,
        variants: [row, row],
        academicBest: row,
        portal: {
          desktop: false,
          grade: "1학년",
          status: portalRead("재학"),
          digits: portalRead("2016123456"),
          original: portalRead("2016123456", "2016123456", 60),
          name: portalRead("홍긴", "홍긴", 45),
          nameCell: pair,
          nameWide: pair,
          ...patch,
        },
      },
    ]);
  };
  assert.deepEqual(verify(), { issue: "", checkNumber: "2016123456" });
  assert.deepEqual(verify({ name: portalRead("홍긴") }), verify());
  for (const patch of [
    { name: portalRead("홍긴"), nameWide: undefined },
    { name: portalRead("홍길동수", "홍길동수", 40) },
    { nameWide: undefined },
    { nameCell: [pair[0], portalRead("홍길")] },
    { nameWide: [pair[0], portalRead("홍길순")] },
    { nameCell: [pair[0], portalRead("홍길동", "홍길동", 70)] },
    { original: portalRead("2016123457") },
  ])
    assert.ok(verify(patch).issue);
  for (const [key, value] of [
    ["홍긴", "홍길순 남"],
    ["홍긴", "홍길순"],
    ["2016123456", "2016123457"],
    ["재학", "졸업"],
    ["학사과정", "석사과정"],
  ])
    assert.ok(verify({}, page.replace(key, value)).issue);
});

test("졸업생 KUPID는 학년 옆 졸업만 인정하고 졸업증명서와 분리합니다", () => {
  const alumni = {
    kind: "verify",
    details: { ...student.details, role: "alumni" },
  };
  const text = portal.replace("4학기 재학", "4학년 졸업");
  const yes = { issue: "", checkNumber: "2016123456" };
  const check = (t = text, q = alumni) =>
    verifyPortal(portalRead(t), undefined, undefined, undefined, q);
  assert.deepEqual(check(), yes);
  assert.deepEqual(check(text.replace("4학년", "8학기")), yes);
  assert.ok(check(text, student).issue);
  assert.ok(
    check(text, { ...alumni, details: { ...alumni.details, known: false } })
      .issue,
  );
  assert.ok(
    check(text, { ...alumni, details: { ...alumni.details, proof: undefined } })
      .issue,
  );
  assert.ok(check("고려대학교 졸업증명서 성명 홍길동 경영학과").issue);
  for (const state of [
    "재학",
    "휴학",
    "수료",
    "졸업예정",
    "졸업유예",
    "졸업일자",
    "학사학위취득유예",
    "미졸업",
    "제적",
    "",
  ]) {
    assert.ok(
      check(text.replace("졸업", state) + "\n졸업일자 2024-02-25").issue,
      state,
    );
  }
  for (const [a, b] of [
    ["4학년 졸업", "졸업"],
    ["학사과정", "대학원 석사과정"],
    ["홍길동", "박가상"],
    ["경영학과(경영)", "전자공학과"],
    ["2016123456", ""],
  ])
    assert.ok(check(text.replace(a, b)).issue);
  const layout = (state, body = text, patch = {}) =>
    screen(alumni, [
      {
        ...portalRead(body),
        variants: [portalRead(body), portalRead(body)],
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("홍길동"),
          original: portalRead("2016123456"),
          digits: portalRead("2016123456"),
          status: portalRead(state),
          ...patch,
        },
      },
    ]);
  assert.deepEqual(layout("졸업"), yes);
  assert.deepEqual(
    layout("졸업", text, {
      desktop: true,
      program: portalRead("학과/전공 경영학과 과정 학사과정"),
    }),
    yes,
  );
  assert.ok(layout("졸업유예").issue);
  assert.ok(layout("졸업", text.replace("졸업", "졸업예정")).issue);
  assert.ok(layout("졸업", text.replace("졸업", "재학")).issue);
});

test("학과의 가운데점이 저신뢰 하이픈으로 읽혀도 나머지 글자와 학번을 대조합니다", () => {
  const check = (department, weak = "-") => {
    const r = portalRead(
      portal
        .replace("4학기", "1학년")
        .replace("경영학과(경영)", "전자 - 기계융합공학과"),
      weak,
      0,
    );
    const layout = {
      desktop: false,
      grade: "1학년",
      name: portalRead("홍길동"),
      status: portalRead("재학"),
      digits: portalRead("2016123456"),
      original: portalRead("2016123456"),
    };
    return screen({ ...student, details: { ...student.details, department } }, [
      { ...r, variants: [r, r], portal: layout },
    ]);
  };
  for (const sep of ["·", "-", " ", "", "ㆍ", "–"])
    assert.deepEqual(check("전자" + sep + "기계융합공학과"), {
      issue: "",
      checkNumber: "2016123456",
    });
  for (const wrong of [
    "전자기계공학과",
    "기계융합공학과",
    "전자·정보융합공학과",
    "전자X기계융합공학과",
  ])
    assert.match(check(wrong).issue, /학과/);
  assert.match(check("전자·기계융합공학과", "기계융합공학과").issue, /학과/);
});

test("학과 중간의 콜론 오독과 학사과정 판독을 구분합니다", () => {
  const check = (department, read, degree = "학사과정", spatial = true) => {
    const q = { ...student, details: { ...student.details, department } };
    const r = portalRead(
      portal
        .replace("4학기", "4학년")
        .replace("경영학과(경영)", read)
        .replace("학사과정", degree),
      ":",
      0,
    );
    if (!spatial) return verifyPortal(r, r, r, undefined, q);
    return screen(q, [
      {
        ...r,
        variants: [r, r],
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("홍길동"),
          status: portalRead("재학"),
          digits: portalRead("2016123456"),
          original: portalRead("2016123456"),
        },
      },
    ]);
  };
  for (const spatial of [true, false]) {
    for (const sep of [":", "：", "∶", " : "])
      for (const dept of ["전자·기계융합공학과", "디스플레이·반도체물리학부"])
        assert.deepEqual(
          check(dept, dept.replace("·", sep), "학사과정", spatial),
          { issue: "", checkNumber: "2016123456" },
        );
    assert.match(
      check("전자·기계융합공학과", "전자:정보융합공학과", "학사과정", spatial)
        .issue,
      /학과( 표기)?$/,
    );
    for (const degree of [
      "미확인",
      "주민등록번호 과정 학사과정",
      "학사과정아님",
    ])
      assert.match(
        check("전자·기계융합공학과", "전자:기계융합공학과", degree, spatial)
          .issue,
        /필요 · 학사과정$/,
      );
    assert.match(
      check("경영학과", "경영학과", "대학원 석사과정", spatial).issue,
      /대학원/,
    );
  }
});

test("낮은 학번 점수는 숫자 칸과 원문 두 모델이 같은 학번 전체를 확인해야 합니다", () => {
  const id = "2016123456";
  const text = portal
    .replace("4학기", "1학년")
    .replace("홍길동 남", "홍길동 남\nABC13579");
  const row = portalRead(text, id, 55);
  const check = (patch = {}, best = row, initial = row, sparse = row) =>
    screen(student, [
      {
        ...initial,
        variants: [initial, sparse],
        academicBest: best,
        portal: {
          desktop: false,
          grade: "1학년",
          name: portalRead("홍길동"),
          status: portalRead("재학"),
          digits: portalRead(id, id, 78),
          original: portalRead(id, id, 83),
          ...patch,
        },
      },
    ]);
  const ok = { issue: "", checkNumber: id };
  assert.deepEqual(check(), ok);
  assert.deepEqual(check({}, portalRead(text + "\n계좌번호 2016999999")), ok);
  for (const bad of [
    { digits: portalRead(id, id, 60) },
    { original: portalRead(id, id, 79) },
    { digits: portalRead(id + "1") },
    { original: portalRead("2016123457", "2016123457", 83) },
    { name: portalRead("홍길순") },
    { status: portalRead("휴학") },
  ])
    assert.ok(check(bad).issue);
  for (const bad of [
    text.replace(id, "2016123457"),
    text.replace(id, "1" + id),
    text.replace(id, "계좌번호 " + id),
    text.replace("홍길동", "홍길순"),
    text.replace("1학년", "2학년"),
    text.replace("학사과정", "석사과정"),
    text.replace(id, id + "\n" + id),
  ]) {
    assert.ok(check({}, portalRead(bad)).issue);
    assert.ok(check({}, row, portalRead(bad)).issue);
  }
  assert.ok(
    check({}, row, row, portalRead(text.replace(id, "2016123457"))).issue,
  );
  assert.ok(check({}, null).issue);
});

test("학부와 소속 전공을 합친 입력은 소속 관계와 명시된 전공을 확인합니다", () => {
  const check = (proof, department) => {
    const r = portalRead(portal.replace("경영학과(경영)", proof));
    return verifyPortal(r, r, r, undefined, {
      ...student,
      details: { ...student.details, department },
    });
  };
  const faculty = "공공사회·통일외교학부";
  for (const [proof, typed] of [
    [faculty, "공공사회통일외교안보학부"],
    [faculty + " 통일외교안보전공", "공공사회통일외교안보학부"],
    ["국제스포츠학부", "국제스포츠과학과"],
    ["융합경영학부", "융합경영학부 글로벌경영전공"],
    ["글로벌학부", "글로벌학부(한국학전공)"],
    ["경제통계학부", "경제통계학부 빅데이터전공"],
    ["가상융합학부 융합디자인전공", "가상융합디자인학부"],
  ])
    assert.deepEqual(check(proof, typed), {
      issue: "",
      checkNumber: "2016123456",
    });
  for (const [proof, typed] of [
    [faculty, "공공사회통일외교안전학부"],
    [faculty, "통일외교안보전공"],
    [faculty, "공공사회통일외교학부 한국학전공"],
    [faculty + " 공공사회학전공", "공공사회통일외교안보학부"],
    ["융합경영학부 글로벌경영전공", "융합경영학부 디지털경영전공"],
    ["국제스포츠학부", "국제스포츠경제학과"],
    ["가상융합학부", "가상융합디자인학부"],
  ])
    assert.match(check(proof, typed).issue, /학과/);
});

test("모바일 이름 줄과 성별 문자를 같은 학번의 이름 칸 및 본문으로 재확인", () => {
  const text = portal
    .replace("4학기", "4학년")
    .replace("홍길동 남", "홍길동 _ 남");
  const row = portalRead(text),
    pair = [portalRead("홍길동"), portalRead("홍길동")];
  const layout = {
    desktop: false,
    grade: "4학년",
    digits: portalRead("2016123456"),
    original: portalRead("2016123456"),
    status: portalRead("재학"),
    nameCell: pair,
    nameWide: pair,
    name: portalRead("김가상"),
  };
  const check = (patch, raw = row, best = row) =>
    screen(student, [
      {
        ...raw,
        variants: [raw, raw],
        academicBest: best,
        portal: { ...layout, ...patch },
      },
    ]);
  const weak = {
    name: portalRead("김가상", "김가상", 71),
    nameCell: undefined,
  };
  assert.equal(check(weak).issue, "");
  assert.ok(check({ ...weak, nameWide: undefined }).issue);
  assert.ok(
    check(weak, row, portalRead(text.replace("2016123456", "2016123457")))
      .issue,
  );
  const cell = [portalRead("홍 길 동 _ 남"), portalRead("홍 길 동 _ 남")];
  const gender = {
    name: portalRead("홍길동남", "홍길동남", 50),
    nameCell: cell,
    nameWide: cell,
  };
  assert.equal(check(gender).issue, "");
  assert.ok(
    check(gender, portalRead(text.replace("홍길동 _ 남", "홍길동남"))).issue,
  );
  const noisy = portalRead(text.replace("_ 남", "남"), "홍길동", 40);
  assert.ok(check({}, noisy, portalRead(text.replace("_ 남", "님"))).issue);
  const alternate = portalRead(text.replace("_ 남", "님\n=1234,"));
  assert.equal(check({}, noisy, alternate).issue, "");
  assert.ok(check({ nameWide: undefined }, noisy, alternate).issue);
  assert.ok(
    check({}, noisy, portalRead(text.replace("홍길동", "홍길순"))).issue,
  );
  const low = portalRead(text);
  low.scores[0] = 85;
  low.scores[text.match(/\S+/g).indexOf("기본정보")] = 86;
  assert.equal(check({ name: pair[0] }, low, low).issue, "");
  low.scores[0] = 50;
  assert.ok(check({ name: pair[0] }, low, low).issue);
});

test("긴 학적정보는 확대 판독 세 번의 동일한 이름·학번·재학·전공·과정을 요구", () => {
  const text =
    portal.replace("4학기", "4학년").replace("홍길동 남", "홍길동 _ 남") +
    "\n다음항목";
  const row = portalRead(text),
    blurred = portalRead("기본정보");
  const verify = (last, base = blurred) =>
    screen(student, [
      { ...base, variants: [blurred, blurred], scroll: [row, row, last] },
    ]);
  assert.deepEqual(verify(row), { issue: "", checkNumber: "2016123456" });
  for (const [before, after] of [
    ["홍길동", "김가상"],
    ["2016123456", "2016123457"],
    ["재학", "미재학"],
    ["재학", "휴학"],
    ["경영학과", "경제학과"],
    ["학사과정", "대학원"],
    ["학사과정", "학사과정수료"],
  ])
    assert.ok(verify(portalRead(text.replace(before, after))).issue, before);
  assert.ok(verify(row, portalRead("학적정보 대학원 석사과정")).issue);
});

test("학번 숫자 칸만 한 자리 오독하면 원본 행과 두 본문 모델의 전체 학번을 사용", () => {
  const id = "2016123456",
    wrong = "2018123456";
  const text = portal
    .replace("4학기", "4학년")
    .replace("홍길동 남", "홍 길 동 _ 남\nABC12345");
  const page = portalRead(text, id, 79);
  const best = portalRead(
    text.replace(id, "노고" + id).replace("4학년", "거/4학년"),
    id,
    89,
  );
  const check = (patch = {}, bestRead = best, other = page, primary = page) =>
    screen(student, [
      {
        ...primary,
        variants: [primary, other],
        academicBest: bestRead,
        portal: {
          name: portalRead("홍길동"),
          desktop: false,
          grade: "4학년",
          status: portalRead("재학"),
          original: portalRead(id, id, 90),
          digits: portalRead(wrong, wrong, 80),
          ...patch,
        },
      },
    ]);
  assert.deepEqual(check(), { issue: "", checkNumber: id });
  for (const patch of [
    { digits: portalRead(wrong) },
    { digits: portalRead("2018127456", "2018127456", 80) },
    { original: portalRead(id, id, 78) },
    { name: portalRead("홍길순") },
    { status: portalRead("휴학") },
  ])
    assert.ok(check(patch).issue);
  assert.ok(check({}, null).issue);
  const conflict = portalRead(text.replace(id, wrong));
  assert.ok(check({}, best, conflict).issue);
  assert.ok(check({}, best, page, conflict).issue);
  for (const altered of [
    text.replace(id, wrong),
    text.replace(id, "1" + id),
    text.replace(id, id + "1"),
    text.replace(id, "계좌번호 " + id),
    text.replace("홍 길 동", "홍 길 순"),
    text.replace("재학", "휴학"),
    text.replace("4학년", "2학년"),
    text + "\n" + id,
    text.replace("학사과정", "대학원"),
  ])
    assert.ok(check({}, portalRead(altered)).issue);
});

test("스크롤된 학적정보는 반복된 제목과 이름 칸을 대조하고 학년 줄 경계를 보존한다", () => {
  const page = portal
    .replace("학사행정", "흐린 학사행정\n포털 학사행정")
    .replace("기본정보\n", "")
    .replace("홍길동 남", "홍 길동 _ 남")
    .replace("4학기 재학\n", "4학년 재학\n잡음 [ ");
  const main = portalRead(page);
  main.scores[1] = 38;
  const best = portalRead(
    page
      .replace("학사행정", "학사형정")
      .replace("포털 학사행정", "포털")
      .replace("_ 남", "님"),
  );
  const cell = () => [
    portalRead("홍 길동", "길동", 87),
    portalRead("홍길동", "홍길동", 90),
  ];
  const check = (change = {}, other = best, q = student) =>
    verifyPortal(
      {
        ...main,
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("홍길동", "홍길동", 87.56),
          nameCell: cell(),
          nameWide: cell(),
          digits: portalRead("2016123456"),
          original: portalRead("2016123456", "2016123456", 87),
          status: portalRead("재학"),
          ...change,
        },
      },
      best,
      main,
      other,
      q,
    );
  assert.deepEqual(check(), { issue: "", checkNumber: "2016123456" });
  for (const [a, b] of [
    ["홍 길동", "홍 길순"],
    ["님", "수"],
    ["2016123456", "2016123457"],
    ["재학", "졸업"],
    ["재학", "재학예정"],
    ["학사과정", "석사과정"],
  ])
    assert.ok(check({}, portalRead(best.text.replace(a, b))).issue, a + b);
  assert.ok(check({ nameCell: undefined }).issue);
  assert.ok(
    check({ nameWide: [portalRead("홍길순"), portalRead("홍길동")] }).issue,
  );
  assert.ok(check({}, best, { ...student, duplicate: true }).issue);
});

test("사진 잡음과 받침 오독은 원본 이름 전체와 네 번의 같은 학번·학년·학과가 필요하다", () => {
  const text = portal
    .replace("4학기", "4학년")
    .replace("홍길동 남", "/ 홍 길동 _ 남");
  const variant = portalRead(
    text.replace("/ 홍 길동 _ 남", "< 호 기 도 나"),
    "호",
    30,
  );
  const sparse = portalRead(
    text.replace("/ 홍 길동 _ 남", "혼 기도"),
    "혼",
    76,
  );
  const check = (
    a = portalRead(text),
    b = variant,
    c = sparse,
    d = variant,
    q = student,
  ) => verifyPortal(a, b, c, d, q);
  assert.deepEqual(check(), { issue: "", checkNumber: "2016123456" });
  for (const [from, to] of [
    ["홍 길동", "홍 길순"],
    ["홍 길동", "홍 길동수"],
    ["홍 길동", "호 기도"],
    ["학적정보", ""],
    ["2016123456", "2016123457"],
    ["재학", "휴학"],
    ["학사과정", "석사과정"],
    ["경영학과", "경제학과"],
  ])
    assert.ok(check(portalRead(text.replace(from, to))).issue, from + to);
  for (const [from, to] of [
    ["호 기 도", "호 미 도"],
    ["2016123456", "2016123457"],
    ["4학년", "2학년"],
    ["재학", "미재학"],
    ["학사과정", ""],
    ["경영학과", "경제학과"],
  ])
    assert.ok(
      check(undefined, portalRead(variant.text.replace(from, to), "호", 30))
        .issue,
      from + to,
    );
  assert.ok(check(undefined, undefined, portalRead(sparse.text)).issue);
  assert.ok(check(portalRead(text, "길동", 60)).issue);
  assert.ok(
    check(undefined, undefined, undefined, variant, {
      ...student,
      details: { ...student.details, name: "혼기도" },
    }).issue,
  );
});

test("모바일 이름과 성별이 붙으면 별도 줄의 이름 전체와 동일 학번으로 확인한다", () => {
  const page = portal.replace("4학기", "4학년");
  const raw = page.replace("홍길동 남", "홍 일 동 _ 남");
  const joined = page.replace("홍길동 남", "' 홍 길 동남");
  const sparse = page.replace("홍길동 남", "홍 길 동\n남");
  const cells = [portalRead("옹 길동"), portalRead("옹길동")];
  const check = ({
    typed = "홍길동",
    first = portalRead(raw, "일", 32),
    enhanced = joined,
    split = sparse,
    best = joined,
    patch = {},
    task = student,
  } = {}) =>
    verifyPortal(
      {
        ...first,
        portal: {
          desktop: false,
          grade: "4학년",
          name: portalRead("홍길동", "홍길동", 86),
          nameCell: cells,
          nameWide: cells,
          original: portalRead("2016123456"),
          digits: portalRead("2016123456"),
          status: portalRead("재학"),
          ...patch,
        },
      },
      portalRead(enhanced, "동남", 35),
      portalRead(split),
      portalRead(best, "동남", 35),
      { ...task, details: { ...task.details, name: typed } },
    );
  assert.deepEqual(check(), { issue: "", checkNumber: "2016123456" });
  for (const typed of ["옹길동", "홍일동", "홍길동남", "홍길", "김가상"])
    assert.ok(check({ typed }).issue, typed);
  for (const [from, to] of [
    ["홍 길", "김 길"],
    ["동남", "동여"],
    ["동남", "동수남"],
    ["2016123456", "2016123457"],
    ["4학년", "14학년"],
    ["재학", "미재학"],
    ["재학", "휴학"],
    ["경영학과(경영)", "경제학과"],
    ["학사과정", "석사과정"],
  ])
    assert.ok(check({ best: joined.replace(from, to) }).issue, from + to);
  for (const change of [
    { first: portalRead(raw) },
    { split: sparse.replace("동\n남", "동남") },
    { enhanced: joined.replace("동남", "동수") },
    { patch: { name: portalRead("홍길동", "홍길동", 79) } },
    { patch: { original: portalRead("2016123457") } },
    { patch: { nameWide: [portalRead("홍길순"), cells[0]] } },
    { task: { ...student, duplicate: true } },
    { task: { ...student, details: { ...student.details, conflict: true } } },
  ])
    assert.ok(check(change).issue, JSON.stringify(change));
});

test("스크롤된 모바일 학적은 포털 경로와 두 모델의 학번·학년·학과 대조로 보완한다", () => {
  const id = "2016123456";
  const body = portal
    .replace("학사행정", "지식기반포털 각사행정")
    .replace("기본정보\n", "")
    .replace("홍길동 남", "홍 길 동 _ 남\nHONG")
    .replace("4학기", "[ 포 4학년");
  const cells = [portalRead("홍 길 동"), portalRead("홍길동")];
  const check = (first, b = body, d = body, changes = {}, q = student) =>
    verifyPortal(
      {
        ...portalRead(first),
        portal: {
          desktop: false,
          grade: "4학년",
          status: portalRead("재학"),
          name: portalRead("홍길동", "홍길동", 86),
          digits: portalRead(id),
          original: portalRead(id, id, 83),
          nameCell: cells,
          nameWide: cells,
          ...changes,
        },
      },
      portalRead(b),
      portalRead(body),
      portalRead(d),
      q,
    );
  const badDigits = body.replace(id, id + "1");
  const expected = { issue: "", checkNumber: id };
  assert.deepEqual(check(badDigits), expected);
  assert.deepEqual(
    check(body, body.replace("_ 남", "남"), body, {
      name: portalRead("홍길동"),
    }),
    expected,
  );
  for (const [a, b] of [
    [id, "2016123457"],
    ["홍 길 동", "홍 길 순"],
    ["재학", "재학예정"],
    ["재학", "휴학"],
    ["4학년", "3학년"],
    ["경영학과", "무역학과"],
    ["학사과정", "석사과정"],
    ["지식기반포털", "포털"],
  ])
    assert.ok(check(badDigits, body.replace(a, b)).issue, a);
  for (const changes of [
    { nameCell: undefined },
    { nameWide: [portalRead("홍길순"), cells[1]] },
    { original: portalRead("2016123457") },
  ])
    assert.ok(check(badDigits, body, body, changes).issue);
  assert.ok(
    check(badDigits, body, body, {}, { ...student, duplicate: true }).issue,
  );
});

test("두 구간의 증빙은 순서와 무관하게 대조하고 모호한 후보나 재사용은 보류한다", () => {
  const first = {
    route: "서울 → 조치원",
    method: "기차",
    paidAt: "2026-12-27T00:00",
    won: 13000,
  };
  const second = { ...first, route: "조치원 → 대전" };
  const receipt = (route) =>
    scan(`결제일 2026.12.27 탑승일 2026.12.27 탑승완료 열차 ${route} 결제금액 13,000원 승인번호 12345678`);
  const check = (legs, scans) =>
    screen({ kind: "request", details: { status: "REVIEW", legs } }, scans);
  const a = receipt("서울 조치원");
  const b = receipt("조치원 대전");
  assert.equal(check([first, second], [b, a]).issue, "");
  assert.ok(check([first, second], [a, a]).issue);
  assert.ok(check([first, first], [a, b]).issue);
  assert.ok(check([first, second], [a, receipt("서울 조치원 대전")]).issue);
});
