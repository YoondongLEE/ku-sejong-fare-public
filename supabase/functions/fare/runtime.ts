// 서버 환경 설정과 바이트 변환, 개인정보 보호에 사용하는 공통 함수다.

export const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw Error("503");
  return v;
};
export const enc = new TextEncoder();
export const bytes = (s: string) =>
  Uint8Array.from(atob(s), (x) => x.charCodeAt(0));

// 바이트를 API에서 전달할 수 있는 문자열로 직렬화한다.
export function base64(buf: Uint8Array) {
  let out = "";
  for (let k = 0; k < buf.length; k += 8192)
    out += String.fromCharCode(...buf.subarray(k, k + 8192));
  return btoa(out);
}

// 같은 값의 일치 여부를 비교할 서버용 식별자를 만든다.
export async function mac(text: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(env("HMAC_KEY")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))),
  );
}

// 전달받은 문맥과 키로 보관 값을 암호화하거나 복원한다.
export async function protect(value: string, decrypt = false, context = "") {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(env("ACCOUNT_KEY")),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  if (decrypt) {
    const [iv, cipher] = value.split(".");
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes(iv), additionalData: enc.encode(context) },
        key,
        bytes(cipher),
      ),
    );
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return (
    base64(iv) +
    "." +
    base64(
      new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: enc.encode(context) },
          key,
          enc.encode(value),
        ),
      ),
    )
  );
}
