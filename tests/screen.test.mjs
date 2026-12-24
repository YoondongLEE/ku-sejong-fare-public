import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
const source = ts.transpile(readFileSync("src/screen.ts", "utf8"), {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2022,
});
const { screen } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
const scan = (text, confidence = 95) => ({ text, confidence });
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
  const leg = { route: "서울 → 조치원", method: "기차", won: 13000 };
  const q = { kind: "request", details: { status: "REVIEW", legs: [leg] } };
  const t = "2026.12.27 열차 서울 조치원 결제금액 13,000원 승인번호 12345678";
  assert.equal(screen(q, [scan(t)]).issue, "");
  for (const s of [
    t + " 취소",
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
