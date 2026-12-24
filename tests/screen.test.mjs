import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
const source = ts.transpile(readFileSync("src/screen.ts", "utf8"), {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2022,
});
const { screen: classify } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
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
test("증명서 대조 및 수동 분기", () => {
  const q = {
    kind: "verify",
    details: {
      known: true,
      role: "student",
      name: "홍길동",
      department: "경영학과",
    },
  };
  const photo = scan(
    "고려대학교 재학증명서 성명 홍길동 학번 2026123456 경영학과",
  );
  assert.equal(screen(q, [photo]).checkNumber, "2026123456");
  for (const text of [
    photo.text.replace("홍길동", "홍길순"),
    photo.text.replace("재학", "졸업"),
    photo.text + " 견본",
  ])
    assert.ok(screen(q, [scan(text)]).issue);
  assert.ok(screen(q, [{ ...photo, confidence: 70 }]).issue);
  assert.ok(screen({ ...q, duplicate: true }, [photo]).issue);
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

test("한 증명서의 세 판독에서 항목별 점수만 대조합니다", () => {
  const q = {
    kind: "verify",
    details: {
      known: true,
      role: "student",
      name: "홍길동",
      department: "경영학과",
    },
  };
  const text =
    "고려대학교 재 학 증 명 서 성 명 : 홍 길 동 학 번 : 2016123456 경영학과 꼬리말";
  const reading = (value = text, weak = "꼬리말") => ({
    text: value,
    confidence: 65,
    scores: value.split(/\s+/).map((word) => (word === weak ? 30 : 94)),
  });
  const check = (a, b = a, c = a) => screen(q, [{ ...a, variants: [b, c] }]);
  assert.deepEqual(
    check(reading(text, "경영학과"), reading(text, "고려대학교")),
    {
      issue: "",
      checkNumber: "2016123456",
    },
  );
  assert.match(check(reading(text, "경영학과")).issue, /학과\(30점\)/);
  assert.match(check(reading(text.replace("학 번", "발급번호"))).issue, /학번/);
  assert.match(
    check(reading(text.replace("홍 길 동", "홍 길 동 수"))).issue,
    /성명/,
  );
  assert.match(
    check(reading(text.replace("홍 길 동", "김 가 상")), reading()).issue,
    /성명/,
  );
  for (const other of [
    text + " 견본",
    text + " 졸업증명서",
    text.replace("2016123456", "2016123457"),
    text + " 학번 2016123456",
  ])
    assert.ok(check(reading(), reading(other)).issue);
  for (const scores of [[], [NaN], reading().scores.map(() => 101)]) {
    assert.ok(check({ ...reading(), confidence: 100, scores }).issue);
  }
  assert.ok(
    screen({ ...q, duplicate: true }, [
      { ...reading(), variants: [reading(), reading()] },
    ]).issue,
  );
  assert.match(
    screen({ kind: "attendance" }, [
      { ...reading(), variants: [reading(), reading()] },
    ]).issue,
    /신뢰도/,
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
  assert.ok(
    check({ row, word: [read("박가상", 81), read("박가상", 87)] }).issue,
  );
});

test("학번 미기재 학적 증명, 입력 학번 필요, 졸업 및 포털과 구분", () => {
  const details = {
    role: "student",
    known: true,
    name: "김가상",
    department: "경영학과",
  };
  const check = (title, overrides = {}, extra = "") =>
    screen({ kind: "verify", details: { ...details, ...overrides } }, [
      scan(
        title +
          "\n성 명 김 가 상\n소 속 경영대학 경영학과\n2024년 3월 31일\n고 려 대 학 교\n" +
          extra,
      ),
    ]);
  for (const title of [
    "재 학 증 명 서",
    "초과학기 재학증명서",
    "휴학증명서",
    "수 료 증 명 서",
    "학년수료증명서",
    "학사학위취득 유예확인서",
    "졸업유예증명서",
  ]) {
    assert.deepEqual(check(title), { issue: "", numberAbsent: true });
    for (const d of [
      { role: "alumni" },
      { known: false },
      { conflict: true },
      { name: "이학생" },
      { department: "수학과" },
    ])
      assert.ok(check(title, d).issue);
  }
  for (const t of [
    "마이페이지 사용자정보",
    "재학증명서.pdf",
    "졸업증명서",
    "제적증명서",
    "졸업예정증명서",
    "수료예정증명서",
    "졸업장",
    "재학증명서 수료증명서",
  ])
    assert.ok(check(t).issue);
  for (const tag of ["학번 : ???", "학 번 123", "학번 가림"])
    assert.ok(check("재학증명서", {}, tag).issue);
  assert.deepEqual(check("휴학증명서", {}, "학번 2016123456"), {
    issue: "",
    checkNumber: "2016123456",
  });
});
