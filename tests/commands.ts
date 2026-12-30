// 서버 요청을 구성하는 단계만 검사한다. 외부 계정이나 DB 연결은 필요하지 않다.
import assert from "node:assert/strict";
import {
  applyPublication,
  applyReview,
  applyTransferFields,
  commandBody,
  memberOperations,
} from "../supabase/functions/fare/commands.ts";
import type { Body } from "../supabase/functions/fare/database.ts";

const reservation = { id: 1, rid: "00000000-0000-4000-8000-000000000001" };

Deno.test("역할과 작업별 허용 필드를 분리한다", () => {
  for (const op of ["scan", "accountMail", "summary"]) {
    assert.equal(memberOperations.has(op), false);
  }
  for (const op of ["file", "pause", "unpaid", "review", "retry"]) {
    assert.throws(() => commandBody(op, { admin: true }, false, ""), /403/);
  }
  const result = commandBody(
    "reserve",
    {
      ...reservation,
      ownerUid: "fake",
      admin: true,
      files: [],
      account: "fake",
    },
    false,
    "",
  );
  for (const key of ["ownerUid", "admin", "files", "account"]) {
    assert.equal(key in result, false);
  }
});

Deno.test(
  "분할 후원은 정수 금액과 잔액을 함께 확인하고 기존 전액 요청도 받는다",
  () => {
    const reserve = (input: Body) =>
      commandBody("reserve", { ...reservation, ...input }, false, "");
    assert.equal(reserve({}).portion, undefined);
    assert.equal(reserve({ portion: 50, remaining: 100 }).portion, 50);
    assert.equal(reserve({ portion: 100, remaining: 100 }).portion, 100);
    for (const portion of [0, -1, 1.1, 101, "10", undefined]) {
      assert.throws(() => reserve({ portion, remaining: 100 }), /422/);
    }
    assert.throws(() => reserve({ portion: 50 }), /422/);
  },
);

Deno.test(
  "신고 조치와 계좌 수정 요청에는 권한과 미송금 확인이 필요하다",
  async () => {
    await assert.rejects(
      applyTransferFields("resolveReport", {}, {}, false),
      /403/,
    );
    const request = { ...reservation, reason: "holder", accountVersion: 1 };
    const change = async (input: Body) => {
      const body = commandBody("requestAccountFix", input, false, "");
      await applyTransferFields("requestAccountFix", input, body, false);
      return body;
    };
    await assert.rejects(change(request), /422/);
    await assert.rejects(
      change({ ...request, unpaid: true, rid: "bad" }),
      /422/,
    );
    assert.equal((await change({ ...request, unpaid: true })).unpaid, true);
  },
);

Deno.test("공개 동의가 없는 후원 글에는 신원 필드를 등록할 수 없다", () => {
  const input = { ...reservation, message: "응원합니다" };
  const body = commandBody("sponsorPost", input, false, "");
  applyPublication("sponsorPost", input, body, false);
  assert.equal(body.message, input.message);
  assert.equal("name" in body, false);
  assert.throws(
    () =>
      applyPublication("sponsorPost", { ...input, name: "예시" }, body, false),
    /422/,
  );
  assert.throws(
    () => applyPublication("thank", {}, { ...body, rid: null }, false),
    /422/,
  );
});

Deno.test(
  "직접 승인 경로에서도 검토 종류와 학번 입력 예외를 검사한다",
  async () => {
    await assert.rejects(
      applyReview({}, { kind: "request", approve: true }),
      /403/,
    );
    const body: Body = { kind: "verify", approve: true };
    await assert.rejects(applyReview({ numberAbsent: true }, body), /422/);
    await assert.rejects(applyReview({ checkNumber: "bad" }, body), /422/);
    await applyReview({ kupidReviewed: true }, body);
    assert.equal(body.kupid_reviewed, true);
  },
);
