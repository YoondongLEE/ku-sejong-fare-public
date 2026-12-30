// 신청 증빙은 R2에 저장한다. 게시판 사진은 별도 저장소를 사용하며 JPEG 검사만 공유한다.
import { AwsClient } from "npm:aws4fetch@1.0.20";
import jpeg from "npm:jpeg-js@0.4.4";
import { certificateJpeg } from "./certificate.ts";
import { env, bytes } from "./runtime.ts";
import { system } from "./database.ts";

// 비공개 증빙 저장소에 사용할 클라이언트를 준비한다.
export function r2Client() {
  return new AwsClient({
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    region: "auto",
    service: "s3",
    retries: 0,
  });
}

// 서버가 관리하는 객체 키를 저장소 주소로 변환한다.
export function objectUrl(obj: string) {
  return (
    "https://" +
    env("R2_ACCOUNT_ID") +
    ".r2.cloudflarestorage.com/" +
    env("R2_BUCKET") +
    "/" +
    obj
  );
}

// 증빙 객체를 지정한 메서드로 처리한다.
export async function storage(obj: string, method: string, data?: Uint8Array) {
  const r = await r2Client().fetch(objectUrl(obj), {
    redirect: "error",
    method,
    ...(data
      ? {
          body: new Uint8Array(data),
          headers: { "content-type": "image/jpeg" },
        }
      : {}),
  });
  if (!r.ok) {
    console.error("fare.storage", method, r.status);
    throw Error("503");
  }
  return r;
}

// 파기 대기 작업을 가져와 저장소 삭제 결과를 기록한다.
export async function clean() {
  const jobs: string[] = await system("clean");
  for (const obj of jobs) {
    let ok = false;
    try {
      await storage(obj, "DELETE");
      ok = true;
    } catch {}
    await system("deleted", { obj, ok });
  }
}

// 입력 이미지를 바이트로 복원하고 증빙 유형별 형식 제한을 적용한다.
export function decode(file: string, certificate = false) {
  try {
    if (
      typeof file !== "string" ||
      file.length > (certificate ? 1133359 : 920000) ||
      !file.startsWith("data:image/jpeg;base64,")
    )
      throw Error();
    const raw = bytes(file.slice(23));
    if (certificate) {
      const clean = certificateJpeg(raw);
      jpeg.decode(clean, {
        maxResolutionInMP: 6.25,
        maxMemoryUsageInMB: 150,
        formatAsRGBA: false,
        useTArray: true,
        tolerantDecoding: false,
      });
      return clean;
    }
    const img = jpeg.decode(raw, {
      maxResolutionInMP: 2.4,
      maxMemoryUsageInMB: 64,
      useTArray: true,
      tolerantDecoding: false,
    });
    if (
      img.width > 1500 ||
      img.height > 1500 ||
      Math.min(img.width, img.height) < 100
    )
      throw Error();
    // Browser JPEGs may grow when re-encoded without chroma subsampling.
    for (const quality of [80, 68, 55]) {
      const data = jpeg.encode(img, quality).data;
      if (data.length <= 850000) return new Uint8Array(data);
    }
    throw Error();
  } catch {
    throw Error("422");
  }
}
