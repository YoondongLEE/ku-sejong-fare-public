// 계좌 수정 안내 발송 작업을 받아 처리 결과를 서버에 확인시킨다.
// Private standalone Apps Script. Run installAccountMail once as the sender.
// Only the SHA-256 verifier goes to FARE_MAIL_HASH. Never publish this as a web app.

// 안내 발송을 위한 예약 작업을 등록한다.
function installAccountMail() {
  const props = PropertiesService.getScriptProperties();
  const key =
    props.getProperty("mailKey") ||
    (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
  props.setProperty("mailKey", key);
  const hash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    key,
    Utilities.Charset.UTF_8,
  )
    .map((b) => ("0" + (b & 255).toString(16)).slice(-2))
    .join("");
  console.log("FARE_MAIL_HASH=" + hash);
  if (
    !ScriptApp.getProjectTriggers().some(
      (t) => t.getHandlerFunction() === "deliverAccountMail",
    )
  )
    ScriptApp.newTrigger("deliverAccountMail")
      .timeBased()
      .everyMinutes(1)
      .create();
}

// 계좌 안내 발송 예약을 해제한다.
function stopAccountMail() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "deliverAccountMail")
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

// 서버에서 배정한 메일을 보내고 처리 상태를 알린다.
function deliverAccountMail() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(100)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty("mailKey");
    const endpoint = props.getProperty("mailEndpoint");
    if (!key || !endpoint?.startsWith("https://")) throw Error("발신자 설정 필요");

    // 발송 전용 키는 서버 요청에만 넣고 메일 본문에 포함하지 않는다.
    function call(payload) {
      const res = UrlFetchApp.fetch(
        endpoint,
        {
          method: "post",
          contentType: "application/json",
          followRedirects: false,
          headers: { Authorization: "Bearer " + key },
          payload: JSON.stringify(payload),
          muteHttpExceptions: true,
        },
      );
      if (res.getResponseCode() !== 200)
        throw Error("알림 서버 연결 오류 " + res.getResponseCode());
      return JSON.parse(res.getContentText());
    }
    // Persist only opaque IDs in case the message was sent and the ack response was lost.

    // 해당 발송 건의 처리 결과를 회신한다.
    function ack(job) {
      if (call({ action: "ack", job }).ok) props.deleteProperty("sent_" + job);
    }
    for (const k of props.getKeys().filter((k) => k.startsWith("sent_")))
      ack(k.slice(5));
    for (let i = 0; i < 5; i++) {
      if (!MailApp.getRemainingDailyQuota()) return;
      const item = call({ action: "claim" });
      if (item.stop) return stopAccountMail();
      if (!item.job) return;
      if (
        !/^[a-f0-9-]{36}$/.test(item.job) ||
        !/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(item.to)
      )
        throw Error("알림 형식 오류");
      if (!props.getProperty("sent_" + item.job)) {
        try {
          MailApp.sendEmail({
            to: item.to,
            name: "고대 세종 교통비 지원",
            subject:
              "[고대 세종 교통비 지원] 수령 계좌 수정 요청이 도착했습니다",
            body: [
              "후원자가 송금 전에 수령 계좌 수정을 요청했습니다.",
              "기존 매칭은 유지됩니다. 사이트에 로그인한 뒤 ‘내 요청’에서 사유를 확인하고 본인 명의의 계좌로 수정해 주세요.",
              "",
              "내 요청 바로가기",
              "https://ku-sejong-fare.pages.dev/my",
              "",
              "이미 수정하셨다면 추가로 하실 일은 없습니다.",
              "계좌 정보나 비밀번호는 메일로 회신하지 마세요.",
            ].join("\n"),
          });
        } catch (_) {
          throw Error("계좌 수정 알림 발송 실패");
        }
        props.setProperty("sent_" + item.job, "1");
      }
      ack(item.job);
    }
  } finally {
    lock.releaseLock();
  }
}
