import test from "node:test";
import assert from "node:assert/strict";
import { requestNumber } from "../src/shared/requestNumber.ts";

const origin = "https://ku-sejong-fare.pages.dev";
test("운영 신청 번호는 테스트 건을 건너뛰고 첫 실제 신청부터 고정된다", () => {
  assert.equal(requestNumber(1, origin), "테스트");
  assert.equal(requestNumber(2, origin), "#001");
  assert.equal(requestNumber(16, origin), "#015");
  assert.equal(requestNumber(17, origin), "#016");
  assert.equal(requestNumber(1001, origin), "#1000");
});

test("데모에서는 첫 ID부터 그대로 표시한다", () => {
  assert.equal(requestNumber(1), "#001");
  assert.equal(requestNumber(96), "#096");
});
