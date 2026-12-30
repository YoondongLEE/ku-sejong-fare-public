import test from "node:test";
import assert from "node:assert/strict";
import {
  koreanTime,
  displayTime,
  applicationsClosed,
  publicHomeState,
  nextScheduleCheck,
} from "../src/home/deadlines.ts";

test("unset deadlines do not produce appeal dates", () => {
  for (const value of [null, undefined, "", "invalid"])
    assert.equal(koreanTime(value, 5), "미정");
});
test("appeals close five days later at the same Korea time", () => {
  const deadline = "2026-12-27T15:00:00Z";
  assert.equal(koreanTime(deadline), "2026년 12월 28일 00:00:00");
  assert.equal(koreanTime(deadline, 5), "2027년 1월 2일 00:00:00");
});

test("public schedule keeps Korean date and time units intact", () => {
  assert.equal(
    displayTime("2026-12-27T00:00:00Z"),
    "12월\u00a027일 오전\u00a09시",
  );
  assert.equal(
    displayTime("2026-12-27T03:30:00Z"),
    "12월\u00a027일 오후\u00a012:30",
  );
  assert.equal(
    displayTime("2026-12-27T15:00:00Z", 5),
    "1월\u00a02일 오전\u00a012시",
  );
  assert.equal(displayTime("invalid"), "미정");
});

const closes = "2026-12-28T23:59:59.999+09:00";
const lastMs = Date.parse(closes);
const paused = Object.freeze({
  intake: false,
  booking: false,
  ended: false,
  closes,
  deadline: null,
  serverTime: lastMs + 1,
});

test("마감 화면은 실제 종료 상태와 보존 일정을 변경하지 않는다", () => {
  const home = publicHomeState(paused);
  assert.deepEqual(home, { ...paused, ended: true });
  assert.equal(paused.ended, false);
  assert.equal(paused.deadline, null);
  const reopened = { ...paused, booking: true };
  assert.equal(applicationsClosed(reopened), true);
  assert.equal(publicHomeState(reopened), reopened);
});

test("기한 전 일시 중지와 불완전한 응답에서 마감 인사가 노출되지 않는다", () => {
  for (const event of [
    {},
    { ...paused, serverTime: lastMs - 1 },
    { ...paused, serverTime: lastMs },
    { ...paused, intake: true },
    { ...paused, booking: undefined },
    { ...paused, closes: "invalid" },
  ]) {
    assert.equal(publicHomeState(event), event);
  }
});

test("개시 시각과 접수 마지막 밀리초 다음에 서버에 다시 묻는다", () => {
  const now = lastMs - 60_000;
  const open = { intake: true, closes };
  assert.equal(nextScheduleCheck(open, now), lastMs + 1);
  assert.equal(nextScheduleCheck({ starts: closes }, now), lastMs);
  assert.equal(
    nextScheduleCheck({ ...open, serverTime: now + 250 }, now),
    lastMs + 1,
  );
  assert.equal(
    nextScheduleCheck({ ...open, serverTime: now + 1_000 }, now),
    lastMs - 999,
  );
  assert.equal(nextScheduleCheck(open, lastMs + 15_001), lastMs + 1);
  assert.equal(nextScheduleCheck(open, lastMs + 15_002), undefined);
});

test("종료 후, 후원만 가능할 때 또는 시각이 없을 때 경계 타이머를 잡지 않는다", () => {
  for (const event of [
    { intake: true, closes, ended: true },
    { intake: false, booking: true, starts: closes },
    { intake: true, closes: null },
    { starts: "invalid" },
  ])
    assert.equal(nextScheduleCheck(event, lastMs), undefined);
});
