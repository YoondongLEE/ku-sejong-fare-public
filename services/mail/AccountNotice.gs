// 본인 확인용 메일 요청을 검사하고 호출자에게 확인 결과만 반환한다.
// Standalone MailApp web app. Only the deployment copy contains the audience digest.
// Do not install this in the account correction project.

// 확인 메일 발송과 코드 검증 요청을 구분한다.
function doPost(e) {
  // 확인 결과만 포함하는 응답을 만든다.
  function reply(verified) {
    return ContentService.createTextOutput(
      JSON.stringify({ version: 1, verified: verified === true }),
    ).setMimeType(ContentService.MimeType.JSON);
  }

  // 발송 대상과 대조할 고정 길이 값을 만든다.
  function hash(text) {
    return Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      text,
      Utilities.Charset.UTF_8,
    )
      .map((b) => ("0" + (b & 255).toString(16)).slice(-2))
      .join("");
  }
  let input;
  try {
    if (e.postData.length > 768) return reply();
    input = JSON.parse(e.postData.contents);
  } catch (_) {
    return reply();
  }
  if (
    !input ||
    typeof input.uid !== "string" ||
    typeof input.email !== "string" ||
    !/^[a-z0-9._+-]+@korea\.ac\.kr$/.test(input.email) ||
    hash(input.uid + "|" + input.email) !== "__AUDIENCE_SHA256__"
  )
    return reply();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2500)) return reply();
  try {
    const props = PropertiesService.getScriptProperties();
    const cache = {
      get: (k) => props.getProperty(k),
      put: (k, v) => props.setProperty(k, v),
      remove: (k) => props.deleteProperty(k),
    };
    const now = Date.now();
    if (input.action === "request") {
      const sends = JSON.parse(props.getProperty("sent") || "[]").filter(
        (t) => now - t < 86400000,
      );
      if (sends.length >= 8 || sends.some((t) => now - t < 60000))
        return reply();
      // Use a short lived, high entropy nonce to derive a uniformly distributed 8-digit value.
      let n;
      do {
        n = parseInt(Utilities.getUuid().slice(0, 8), 16);
      } while (n >= 4200000000);
      const code = ("0000000" + (n % 100000000)).slice(-8);
      const salt = Utilities.getUuid();
      props.setProperty("sent", JSON.stringify(sends.concat(now)));
      cache.put(
        "challenge",
        JSON.stringify({
          salt,
          digest: hash(salt + code),
          until: now + 600000,
          left: 5,
        }),
      );
      try {
        MailApp.sendEmail({
          to: input.email,
          name: "고대 세종 총회 지원",
          subject: "[고대 세종 총회 지원] 계정 안내 확인 코드",
          body:
            "계정 안내 확인 코드\n\n" +
            code +
            "\n\n10분 이내에 요청한 화면에 입력해 주세요. 한 번만 사용할 수 있습니다.\n본인이 요청하지 않았다면 이 메일을 무시해 주세요. 누구에게도 코드를 알려주지 마세요.",
        });
      } catch (_) {
        cache.remove("challenge");
        props.setProperty("sent", JSON.stringify(sends));
        throw Error("mail unavailable");
      }
      return reply();
    }
    if (
      input.action !== "verify" ||
      typeof input.code !== "string" ||
      !/^[0-9]{8}$/.test(input.code)
    )
      return reply();
    const item = JSON.parse(cache.get("challenge") || "null");
    if (!item || now >= item.until || item.left < 1) {
      cache.remove("challenge");
      return reply();
    }
    const valid = hash(item.salt + input.code) === item.digest;
    if (valid || --item.left === 0) cache.remove("challenge");
    else cache.put("challenge", JSON.stringify(item));
    return reply(valid);
  } finally {
    lock.releaseLock();
  }
}
