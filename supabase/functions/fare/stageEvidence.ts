// 증빙을 검증하고 업로드한 뒤 호출자가 확정할 요청에 파일 식별자를 채운다.
import { mac, base64, protect } from "./runtime.ts";
import { field, requestLeg } from "./requestInput.ts";
import { decode, storage } from "./evidence.ts";
import { payoutFields } from "./accounts.ts";
import { type Body, rpc } from "./database.ts";
import { canSubmitStudentProof } from "../../../src/account/studentEmail.ts";

interface EvidenceContext {
  op: string;
  input: Body;
  body: Body;
  who: string;
  email: string;
  call: (action: string, body: Body) => Promise<Body>;
  setPhase: (phase: string) => void;
}

// 학적 증빙 한 장과 지원 신청의 영수증 묶음은 서로 다른 규칙으로 검증한다.
export async function stageEvidence({
  op,
  input,
  body: b,
  who,
  email,
  call,
  setPhase,
}: EvidenceContext) {
  const isRequest = op !== "verify";
  if (
    !Array.isArray(input.files) ||
    input.files.length < 1 ||
    input.files.length > (isRequest ? 4 : 1)
  )
    throw Error("422");
  if (op === "verify") {
    const profile = await call("me", {});
    if (!canSubmitStudentProof(email, profile.role)) throw Error("403");
    const d = input.details || {};
    if (
      d.proof !== "kupid" ||
      typeof d.number !== "string" ||
      !/^(19|20)\d{8}$/.test(d.number)
    )
      throw Error("422");
    b.details = {
      name: field(d.name),
      department: field(d.department, 50),
      proof: "kupid",
    };
    b.member = await mac("event1:" + field(d.number));
  }
  if (isRequest) {
    if (
      !Array.isArray(input.legs) ||
      input.legs.length < 1 ||
      input.legs.length + (b.taxiMode === "join" ? 0 : 1) !== input.files.length
    )
      throw Error("422");
    Object.assign(b, await payoutFields(input));
    b.direction = field(input.direction);
    b.legs = input.legs.map(requestLeg);
  }
  setPhase("jpeg");
  const images: Uint8Array[] = input.files.map((file: string) =>
    decode(file, op === "verify"),
  );
  setPhase("digest");
  const items = await Promise.all(
    images.map(async (image) => ({
      obj: crypto.randomUUID(),
      size: image.byteLength,
      digest: base64(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", new Uint8Array(image)),
        ),
      ),
    })),
  );
  // Only new forms that disclose temporary number storage opt into it.
  // verifications.details is cleared on decision or expiry.
  if (
    op === "verify" &&
    b.details.proof === "kupid" &&
    input.numberNotice === "review-v1"
  ) {
    b.details.numberCipher = await protect(
      input.details.number,
      false,
      "kupid:" + items[0].obj,
    );
  }
  setPhase("batch");
  // 저장 허가를 받은 파일만 업로드한다. 실패 시 상위 처리기가 단계별 오류를 반환한다.
  const result = await call("batch", { items });
  if (result?.admitted !== true) throw Error("503");
  b.files = items.map((item) => item.obj);
  if (op === "verify" && input.vision === "vision-v1") {
    // Failure to register consent leaves these files on the local-only path.
    await rpc(who, null, "vision", {
      action: "consent",
      payload: { version: input.vision, files: b.files },
    }).catch(() => {});
  }
  for (const [i, image] of images.entries()) {
    setPhase("put");
    await storage(items[i].obj, "PUT", image);
  }
}
