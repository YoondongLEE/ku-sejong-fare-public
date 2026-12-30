// 영수증에서 실제 탑승과 결제 내역을 확인하고 각 구간에 한 장씩 대응시킨다.
import { type Verdict, compact, issue, type Scan } from "./readings.ts";

export type TravelLeg = {
  method: string;
  route: string;
  paidAt: string;
  won: number;
};
type ReceiptReading = { text: string; status: string };

// 시내 교통은 이용일도 허용한다. 장거리 교통은 선결제가 가능해 결제일과 탑승일을 구별한다.
function receiptDate(leg: TravelLeg, text: string) {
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

// 영수증의 사용·취소 여부를 판단할 상태 문구를 추린다.
export function receiptStatus(raw: string) {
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

// 실제 이용으로 인정하기 어려운 상태를 확인한다.
export function unusableTrip(status: string) {
  return /취소|환불|반환|미결제|대기|예정|거절|견본|미탑승|미사용|미이용|미승차|미완료|완료전|완료후|완료시(?!내버스)|완료예|완료아님|완료되지|완료하지|완료안됨|탑승수속|체크인/.test(
    status,
  );
}

// 이용이 끝난 내역을 구별한다.
function completedTrip(
  leg: TravelLeg,
  text: string,
  status: string,
  now: number,
) {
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

// 해당 구간의 날짜·금액과 영수증 내용을 비교한다.
function matchesReceipt(
  leg: TravelLeg,
  ends: string[],
  { text: t, status }: ReceiptReading,
  now: number,
) {
  if (!receiptDate(leg, t) || !completedTrip(leg, t, status, now)) return false;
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
  return (
    transport &&
    t.includes(ends[0]) &&
    t.indexOf(ends[1]) > t.indexOf(ends[0]) &&
    prices.length === 1 &&
    Number(prices[0][1].replaceAll(",", "")) === leg.won &&
    /(?:승인번호|승차권번호|거래번호)[:：]?\d{5,}/.test(t)
  );
}

// 구간별로 서로 다른 영수증이 대응하는지 검사한다.
export function reviewReceipts(
  legs: TravelLeg[],
  scans: Scan[],
  now: number,
): Verdict {
  // 제출 순서는 달라도 된다. 한 구간에 후보가 둘이면 임의로 고르지 않고,
  // 일치한 영수증은 제거해 다른 구간에 재사용할 수 없게 한다.
  const remaining = scans.map(({ text }) => ({
    text: compact(text),
    status: receiptStatus(text),
  }));
  for (const leg of legs) {
    const ends = compact(leg.route).split(/→|->|~|에서/);
    if (
      ends.length !== 2 ||
      ends.some((x) => x.length < 2) ||
      ends[0] === ends[1]
    )
      return issue("출발지·도착지 확인 필요");
    const matches = remaining.filter((receipt) =>
      matchesReceipt(leg, ends, receipt, now),
    );
    if (matches.length !== 1)
      return issue("실제 이용 완료·날짜·금액·구간·환불 여부 확인 필요");
    remaining.splice(remaining.indexOf(matches[0]), 1);
  }
  return issue("");
}
