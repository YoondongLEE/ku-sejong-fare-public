// 요청 본문의 크기와 신청 항목을 검사한다. 허용된 필드만 DB에 전달한다.
import { type Body } from "./database.ts";

// 요청 크기를 제한한 뒤 본문을 읽는다.
export async function read(req: Request, limit = 3750000) {
  const reader = req.body?.getReader();
  if (!reader) throw Error("422");
  const decoder = new TextDecoder();
  let size = 0,
    s = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error("422");
    }
    s += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(s + decoder.decode());
  } catch {
    throw Error("422");
  }
}

// 필수 문자열의 공백과 길이를 검사한다.
export function field(s: unknown, max = 30) {
  if (
    typeof s !== "string" ||
    !s.trim() ||
    s.length > max ||
    /[\u0000-\u001f]/.test(s)
  )
    throw Error("422");
  return s.trim();
}

// 이동 구간과 식비·숙박비에 각각 맞는 날짜와 비용 항목을 검증한다.
export function requestLeg(l: Body) {
  const method = field(l?.method);
  const { passengers } = l;
  if (
    method === "택시"
      ? !Number.isInteger(passengers) || passengers < 1 || passengers > 99
      : passengers !== undefined
  )
    throw Error("422");
  return {
    route: field(l.route, 80),
    won: l.won,
    method,
    paidAt: field(l.paidAt),
    ...(method === "택시" ? { passengers } : {}),
  };
}

// 참여 코드가 정해진 형식인지 검사한다.
export function taxiCode(value: unknown) {
  if (typeof value !== "string" || !/^[0-9A-F]{12}$/.test(value))
    throw Error("422");
  return value;
}

// Never downgrade a split submission to a full-fare request on older deployments.

// 택시 공동 신청의 참여 방식과 금액 정보를 확인한다.
export function taxiFields(input: Body) {
  const { taxiMode, taxiConsent, share, legs, files } = input;
  const joins = taxiMode === "join";
  if (
    (!joins && taxiMode !== "create") ||
    taxiConsent !== "taxi-v1" ||
    !Array.isArray(legs) ||
    legs.length !== 1 ||
    legs[0]?.method !== "택시" ||
    !Number.isInteger(legs[0].passengers) ||
    legs[0].passengers < 2 ||
    legs[0].passengers > 99 ||
    !Number.isSafeInteger(legs[0].won) ||
    legs[0].won < legs[0].passengers ||
    !Array.isArray(files) ||
    files.length !== (joins ? 1 : 2) ||
    (!joins && input.taxiCode !== undefined)
  )
    throw Error("422");
  const { won, passengers } = legs[0];
  if (share !== Math.floor(won / passengers) + (joins ? 0 : won % passengers))
    throw Error("422");
  return {
    taxiMode,
    taxiConsent,
    share,
    ...(joins ? { taxiCode: taxiCode(input.taxiCode) } : {}),
  };
}
