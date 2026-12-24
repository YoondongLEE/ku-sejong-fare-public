import test from "node:test";
import assert from "node:assert/strict";
import { koreanTime } from "../src/deadlines.ts";

test("unset deadlines do not produce appeal dates", () => {
  for (const value of [null, undefined, "", "invalid"])
    assert.equal(koreanTime(value, 5), "미정");
});
test("appeals close five days later at the same Korea time", () => {
  const deadline = "2026-12-27T15:00:00Z";
  assert.equal(koreanTime(deadline), "2026년 12월 28일 00:00:00");
  assert.equal(koreanTime(deadline, 5), "2027년 1월 2일 00:00:00");
});
