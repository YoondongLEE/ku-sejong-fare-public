// Never trust OCR output from an applicant. Run only on retrieved evidence.
type Scan = { text: string; confidence: number };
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
export function screen(q: any, scans: Scan[]): Verdict {
  if (q.duplicate || q.details?.conflict) return issue("중복 의심");
  if (!scans.length || scans.some((x) => !(x.confidence >= 88) || !x.text))
    return issue("판독 신뢰도 부족");
  const all = scans.map((s) => compact(s.text)),
    s = all[0],
    d = q.details;
  if (q.kind === "verify" && scans.length === 1) {
    if (!d.known || !d.name || !d.department)
      return issue("학번 또는 소속 확인 필요");
    const id = [...s.matchAll(/학번[:：]?(\d{6,14})(?!\d)/g)];
    if (
      id.length !== 1 ||
      !s.includes(compact(d.department)) ||
      !["성명", "이름"].some((t) =>
        s.replace(/[:：]/g, "").includes(t + compact(d.name)),
      ) ||
      !s.includes("고려대학교")
    )
      return issue("학교·이름·학과·학번 확인 필요");
    if (/제적|수료|자퇴|견본|예시|샘플|미납/.test(s))
      return issue("증명서 원본 확인 필요");
    const grad = s.includes("졸업증명서"),
      student = /재학증명서|휴학증명서|졸업유예증명서/.test(s);
    if (
      grad === student ||
      !(d.role === "student" ? student : d.role === "alumni" && grad)
    )
      return issue("학적 상태 확인 필요");
    return { issue: "", checkNumber: id[0][1] };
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
      if (
        !receiptDate(leg, t) ||
        /취소|환불|미결제|예매대기|승인거절|견본/.test(t)
      )
        return [];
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
      return issue("영수증 날짜·금액·경로·결제 상태 확인 필요");
    all.splice(matches[0], 1);
  }
  return issue("");
}
