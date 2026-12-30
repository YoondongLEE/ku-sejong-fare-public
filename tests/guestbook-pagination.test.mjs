import test from "node:test";
import assert from "node:assert/strict";
import { paginate } from "../src/community/guestbookPages.ts";

function entry(number, messages = []) {
  return {
    number,
    post: { count: Math.max(1, messages.length), messages },
    offset: 0,
    messages,
  };
}

// 브라우저의 실측 대신 서명과 메시지를 각각 한 줄로 세어 배치 규칙만 확인한다.
const lines = (part) => 1 + part.messages.length;
test("익명 표시가 같아도 별개 서명을 유지하고 한 쪽에 5명 넘게 채운다", () => {
  const entries = Array.from({ length: 18 }, (_, i) => entry(i + 1));
  const pages = paginate(entries, entries.map(lines), 6, lines, false);
  assert.deepEqual(
    pages.map((page) => page.length),
    [6, 6, 6],
  );
  assert.deepEqual(pages.flat(), entries);
});

test("한 선배의 여러 글로 앞쪽 여백을 채우고 뒷글과 후원 횟수를 보존한다", () => {
  const entries = [entry(1, ["첫 글"]), entry(2, ["가", "나", "다"]), entry(3)];
  for (const desktop of [false, true]) {
    const pages = paginate(entries, entries.map(lines), 4, lines, desktop);
    assert.deepEqual(
      pages[0].map((row) => row.messages),
      [["첫 글"], ["가"]],
    );
    assert.deepEqual(
      pages.flat().map((row) => row.number),
      [1, 2, 2, 3],
    );
    assert.deepEqual(pages[1][0].messages, ["나", "다"]);
    assert.equal(pages[1][0].offset, 1);
    assert.equal(pages[1][0].post.count, 3);
    assert.deepEqual(entries[1].messages, ["가", "나", "다"]);
  }
});

test("긴 글의 한글과 이모지는 온전한 글자 단위로 이어진다", () => {
  const glyphs = ["감", "사", "해", "요", "🙇🏻‍♀️", "늘", "💌"];
  const segmenter = new Intl.Segmenter("ko");
  const measure = (part) =>
    1 + Array.from(segmenter.segment(part.messages.join(""))).length;
  const row = entry(1, [glyphs.join("")]);
  const pages = paginate([row], [measure(row)], 4, measure, false);
  assert.deepEqual(
    pages.flatMap((p) => p[0].messages),
    [glyphs.slice(0, 3).join(""), glyphs.slice(3, 6).join(""), glyphs[6]],
  );
});

test("서명만 남은 마지막 쪽의 여백을 줄여도 순서와 익명별 횟수는 유지한다", () => {
  const entries = Array.from({ length: 9 }, (_, i) => entry(i + 1));
  entries[0].post.count = 5;
  for (const desktop of [false, true]) {
    const pages = paginate(entries, entries.map(lines), 4, lines, desktop);
    assert.deepEqual(
      pages.map((page) => page.length),
      desktop ? [3, 3, 2, 1] : [4, 3, 2],
    );
    assert.deepEqual(
      pages.flat().map((row) => row.number),
      [1, 2, 3, 4, 5, 6, 7, 8, 9],
    );
    assert.equal(pages[0][0].post.count, 5);
  }
});

test("두 쪽을 펼칠 때 한쪽만 채울 수 있어도 빈 쪽을 추가하지 않는다", () => {
  const row = entry(1, ["응원합니다"]);
  assert.deepEqual(paginate([row], [2], 4, lines, true), [[row]]);
  assert.deepEqual(paginate([], [], 4, lines, true), []);
});
