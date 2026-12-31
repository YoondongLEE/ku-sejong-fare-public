// 모바일 체험판에는 운영 API와 인증 SDK가 없다. 진행 상태는 이 탭의 메모리에서만 유지한다.
"use strict";
const $ = (s) => document.querySelector(s);
const main = $("main"),
  sheet = $("#sheet"),
  overlay = $("#overlay");
const icons = {
  home: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  guide: "M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21",
  heart: "M12 21 4 13C-3 5 7-1 12 6C17-1 27 5 20 13Z",
  chat: "M21 11C21 16.5 16 20 11 20L4 22 5 17Q2 15 2 11C2 0 21 0 21 11ZM7 10H16M7 14H13",
  my: "M8 5H5Q4 5 4 7V20Q4 22 6 22H18Q20 22 20 20V7Q20 5 18 5H16M8 3H16V7H8ZM8 12H16M8 16H14",
  bell: "M5 10a7 7 0 0 1 14 0v4l2 4H3l2-4ZM10 21Q12 23 14 21",
  right: "M9 5 16 12 9 19",
  left: "M15 5 8 12 15 19",
  down: "M5 9 12 16 19 9",
  arrow: "M4 12H20M13 5 20 12 13 19",
  close: "M5 5 19 19M5 19 19 5",
  reset: "M3 11A9 9 0 1 1 5 18M3 4V11H10",
  check: "M4 12 10 18 21 6",
  external: "M13 4H20V11M20 4 10 14M9 5H4V20H19V15",
  help: "M21.5 12A9.5 9.5 0 1 1 2.5 12 9.5 9.5 0 1 1 21.5 12M9 9A3 3 0 1 1 13 12Q12 12 12 14M12 17V17.2",
  stack: "M2 8 12 3 22 8 12 13ZM2 12 12 17 22 12M2 16 12 21 22 16",
  person: "M16 7A4 4 0 1 1 8 7 4 4 0 1 1 16 7M4 21A8 7 0 0 1 20 21",
  cap: "M2 9 12 4 22 9 12 14ZM5 11V17Q12 22 19 17V11M22 9V16",
  train:
    "M6 3H18Q20 3 20 6V16Q20 18 18 18H6Q4 18 4 16V6Q4 3 6 3ZM4 11H20M12 4V11M8 15H8.1M16 15H16.1M8 18 5 22M16 18 19 22",
  meal: "M3 3V9Q3 14 7 14Q11 14 11 9V3M7 3V22M20 22V3Q15 5 15 14H20",
  hotel: "M3 20V5M21 20V12H3M3 17H21M6 12V8H10V12M13 12V8H17Q21 8 21 12",
  photo: "M3 4H21V20H3ZM3 18 9 12 13 16 16 13 21 18M17 8A1.5 1.5 0 1 1 14 8 1.5 1.5 0 1 1 17 8",
};
const icon = (name, size = 21) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const cash = (n) => n.toLocaleString("ko-KR") + "원";
// 입력한 문장은 HTML로 해석하지 않는다. 캡처 원본의 글과 체험 중 작성한 글도 구분한다.
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const samples = [
  {
    item: "교통비",
    route: "서울역 → 오송역",
    detail: "오는 길 · 기차",
    total: 18000,
    kind: "train",
    message: "첫 기차를 타고 세종에 도착했습니다. 이른 아침부터 함께해 주셔서 감사합니다.",
  },
  {
    item: "식비",
    route: "조치원에서 먹은 점심",
    detail: "식비 · 1인",
    total: 9000,
    kind: "meal",
    message: "동기들과 따뜻한 점심을 먹고 총회에 참석했습니다. 응원해 주셔서 감사합니다.",
  },
  {
    item: "숙박비",
    route: "조치원역 인근 숙소",
    detail: "숙박비 · 1박",
    total: 50000,
    kind: "hotel",
    message: "멀리서 출발해 전날 학교 근처에서 묵었습니다. 덕분에 여유 있게 참석했습니다.",
  },
];
const archive = [
  [371, 0, 20200],
  [357, 1, 7800],
  [368, 2, 50000],
  [430, 0, 34200],
  [350, 1, 32900],
  [330, 2, 66000],
];
const group = (label, text) => `<div class="group">${label}${text}</div>`;
const row = (act, ico, name, tip = "") =>
  `<button class="item" data-act="${act}">${icon(ico)}<span>${name}${tip ? `<small>${tip}</small>` : ""}</span>${icon("right", 17)}</button>`;
const act = (id, text, style = "primary") =>
  `<button class="action ${style}" data-act="${id}">${text}</button>`;
const check = (id, text, done = false) =>
  `<label class="check"><input id="${id}" type="checkbox" ${done ? "checked" : ""}>${text}</label>`;
const memo = (id, label, v) =>
  `<label class="group">${label}<textarea maxlength="140" id="${id}" rows="3" placeholder="140자 이내로 입력해 주세요." autocomplete="off">${esc(v)}</textarea></label>`;
const note = (t) => `<p class="note">${t}</p>`;
const link = (url, label) =>
  `<a class="action" href="${url}" target="_blank" rel="noopener noreferrer">${label}${icon("external", 16)}</a>`;
const title = (s) =>
  `<div class="bar"><button data-act="back" aria-label="뒤로">${icon("left")}</button><h1>${s}</h1><button data-act="help" aria-label="체험 안내">${icon("help")}</button></div>`;
const ok = (s, sub) =>
  `<div class="focus"><div class="seal">${icon("check", 30)}</div><h2>${s}</h2>${note(sub)}</div>`;
const errorBox = '<div class="error" role="alert" hidden></div>';
const presentation = "../flow/index.html";
const dashboard = "../dashboard/index.html";
const say = "추운 날 먼 길 오느라 고생 많았어요. 오늘의 기억이 오래도록 힘이 되기를 바랍니다!";
const thanks = "선배님, 따뜻한 응원 덕분에 무사히 다녀왔습니다. 저도 후배들에게 이 마음을 전하겠습니다!";
const draft = (index = 0) => ({
  index,
  split: true,
  proof: false,
  consent: false,
  message: samples[index].message,
});
const posted = (form) => ({ ...form, gifts: [], reply: "", hold: null });
function initial() {
  return {
    page: "home",
    verified: false,
    form: draft(),
    post: null,
    amount: 0,
    thanksDraft: thanks,
    events: [],
    unread: false,
  };
}
let state = initial(),
  previous = [],
  lastFocus,
  toastTimer;
const item = () => samples[state.post.index];
const paid = () => state.post.gifts.reduce((s, g) => s + g.amount, 0);
const left = () => item().total - paid();
const activeRole = () =>
  ["donate", "reserve", "transfer", "sent"].includes(state.page)
    ? "졸업생"
    : ["student", "apply", "wait", "mine", "thanks"].includes(state.page)
      ? "재학생"
      : "체험판";
const menu = [
  ["home", "home", "홈"],
  ["guide", "guide", "이용 안내"],
  ["support", "heart", "후원하기"],
  ["stories", "chat", "나눈 마음"],
  ["mine", "my", "내 요청"],
];
const views = {
  home,
  guide,
  student,
  apply,
  wait: mine,
  mine,
  donate,
  reserve,
  transfer,
  sent,
  thanks: thankForm,
  thread,
  stories,
};
const isTouchLayout = matchMedia("(max-width:660px),(max-height:560px)");
function adjust() {
  const scale = isTouchLayout.matches ? 1 : Math.min(1, (innerHeight - 46) / 872);
  $("#stage").style.cssText = `--fit:${scale};width:${scale * 418}px;height:${scale * 872}px`;
}
window.addEventListener("resize", adjust);
adjust();
$("aside").innerHTML = `<button data-act="help"><span class="icon">${icon("help")}</span>체험 안내</button>
<button data-act="reset"><span class="icon">${icon("reset")}</span>처음부터</button>
<a href="${presentation}"><span class="icon">${icon("stack")}</span>12단계 보기</a>`;
function render() {
  const role = activeRole();
  $("header").innerHTML =
    `<button class="brand" data-act="home"><img src="../../public/korea-university.png" alt="">고대 총회 지원</button>
  <button class="context" data-act="menu">${role === "체험판" ? role : role + " 체험"}${icon("down", 15)}</button>
  <button class="bell" data-act="alerts" aria-label="알림">${icon("bell", 22)}${state.unread ? '<i class="dot"></i>' : ""}</button>`;
  const on =
    role === "졸업생"
      ? "support"
      : role === "재학생"
        ? "mine"
        : state.page === "thread"
          ? "stories"
          : state.page;
  $("nav").innerHTML = menu
    .map(
      ([id, i, t]) =>
        `<button data-act="${id}" ${id === on ? 'aria-current="page"' : ""}>${icon(i, 22)}${t}</button>`,
    )
    .join("");
  main.innerHTML = `<div class="enter">${views[state.page]()}</div>`;
  main.scrollTop = 0;
  main.focus({ preventScroll: true });
  extra();
  tick();
}
function go(page, clear = false) {
  closeSheet();
  $("#toast").textContent = "";
  if (clear || page === "home") previous = [];
  else if (state.page !== page) previous.push([state.page, main.scrollTop]);
  state.page = page;
  render();
}
function back() {
  const [page, top] = previous.pop() || ["home", 0];
  state.page = page;
  render();
  main.scrollTop = top;
}
function openSheet(name, content) {
  $("#toast").textContent = "";
  if (overlay.hidden) lastFocus = document.activeElement;
  $("#surface").inert = true;
  $("aside").inert = true;
  overlay.hidden = false;
  sheet.innerHTML = `<div class="bar"><h2 id="caption">${name}</h2><button data-act="close" aria-label="닫기">${icon("close")}</button></div><div class="stack">${content}</div>`;
  sheet.scrollTop = 0;
  sheet.focus({ preventScroll: true });
}
function closeSheet() {
  if (overlay.hidden) return;
  overlay.hidden = true;
  sheet.replaceChildren();
  $("#surface").inert = false;
  $("aside").inert = false;
  lastFocus?.focus({ preventScroll: true });
}
function notify(t) {
  clearTimeout(toastTimer);
  $("#toast").textContent = t;
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 2200);
}
function log(t) {
  state.events.unshift(t);
  state.unread = true;
}
function fail(t) {
  const e = $(".error");
  e.hidden = false;
  e.textContent = t;
  e.scrollIntoView({ block: "nearest" });
}
function home() {
  const post = state.post;
  return `<div class="hero">
    <div class="year">2026. 12. 27　학생총회</div>
    <h1>세종캠퍼스 학생총회<br><em>참석 비용 지원</em></h1>
    <img src="../../public/campus.svg" alt="">
  </div>
  <dl class="meta"><dt>총회 일시</dt><dd>2026년 12월 27일(일) 13시</dd><dt>장소</dt><dd>고려대학교 세종캠퍼스 테니스장</dd><dt>지원 내용</dt><dd>교통비 · 식비 · 숙박비</dd></dl>
  <div class="pair"><button class="entry primary" data-act="student"><span class="row">재학생 ${icon("arrow", 18)}</span>${post ? "내 요청 보기" : "지원 신청하기"}</button>
  <button class="entry" data-act="support"><span class="row">졸업생 ${icon("arrow", 18)}</span>${post && !left() ? "후원 내역 보기" : "동문 후원하기"}</button></div>
  <p class="homehint">모바일 체험판 · 실제 신청이나 송금은 이루어지지 않습니다.</p>
  <hr>
  ${post ? progress() + row("mine", "my", "내 신청 이어보기", post.hold ? "후원 진행 중" : left() ? "남은 금액 " + cash(left()) : "지원 완료") : '<div class="row"><h2>선후배가 나눈 마음</h2><button data-act="stories" class="note">대화 모음 ' + icon("right", 15) + "</button></div>" + archiveList()}
  ${link(dashboard, "운영 결과 보고서")}`;
}
function guide() {
  return (
    title("이용 안내") +
    `<div class="stack"><div class="box"><h3>총회 당일의 신청과 후원</h3>
  <p>체험 계정 하나로 후배와 선배의 화면을 오갈 수 있습니다. 새로고침하면 처음으로 돌아갑니다.</p>
  ${act("student", "재학생으로 시작하기")}</div>
  <div><details open><summary>신청은 어떻게 하나요?</summary><p>재학생은 학적 인증을 마치고 현장 사진과 영수증을 첨부합니다. 이곳에서는 예시 자료를 선택하면 됩니다.</p></details>
  <details><summary>일부 금액만 후원해도 되나요?</summary><p>분할 후원을 허용한 신청은 1원부터 남은 금액까지 입력할 수 있습니다. 먼저 송금을 표시한 뒤 다음 동문이 이어서 후원합니다.</p></details>
  <details><summary>송금과 입금은 어떻게 확인하나요?</summary><p>실제 서비스에서는 동문이 은행 앱으로 직접 송금합니다. 후배는 계좌에서 입금을 확인하고 문제가 있을 때만 신고합니다.</p></details>
  <details><summary>후원받은 표를 환불했다면?</summary><p>운영자에게 알리고 실제 부담액을 초과한 금액을 해당 후원자에게 직접 돌려줍니다.</p></details></div>
  ${act("support", "졸업생으로 시작하기", "soft")}${link(presentation, "12단계 서비스 흐름")}${link(dashboard, "운영 대시보드")}</div>`
  );
}
function student() {
  return (
    title("재학생 인증") +
    `<div class="stack">
  <div><span class="eyebrow">01　/　02</span><h2>학적을 확인합니다</h2>
  <p>실제 가입 시에는 학교 이메일을 인증하고 KUPID 학적정보 화면을 제출합니다.</p></div>
  <div class="panel"><div class="row"><h3>학적정보</h3><span class="tag">체험용 예시</span></div>
  <dl class="meta"><dt>이름</dt><dd>체험 후배</dd><dt>학번</dt><dd>2026••••••</dd><dt>소속</dt><dd>세종캠퍼스 · 자유전공학부</dd><dt>학적 상태</dt><dd>1학년 · 재학 · 학사과정</dd></dl>
  <div class="notice">학교 이메일 인증을 마친 체험 계정입니다. 실제 서류를 올릴 필요가 없습니다.</div></div>
  ${act("verify", "예시 증빙으로 학적 인증")}${act("support", "졸업생으로 둘러보기", "text")}</div>`
  );
}
function apply() {
  const f = state.form,
    s = samples[f.index];
  return (
    title("지원 신청") +
    `<div class="stack">
  <div class="row"><span class="eyebrow">02　/　02</span><span class="tag">${icon("check", 14)}학적 인증 완료</span></div>
  ${group("지원 항목", `<div class="options">${samples.map((v, i) => `<button class="${i === f.index ? "selected" : ""}" aria-pressed="${i === f.index}" data-act="kind:${i}">${v.item}</button>`).join("")}</div>`)}
  <div class="ticket"><div class="row"><span class="tag">${icon(s.kind, 16)}${s.detail}</span><small>예시 영수증</small></div>
  <p>${s.route}</p><div class="row"><small>2026. 12. ${f.index === 2 ? "26" : "27"}</small><b class="number">${cash(s.total)}</b></div><hr>
  ${act("proof", f.proof ? icon("check", 18) + "현장 사진 · 영수증 첨부 완료" : icon("photo", 18) + "예시 사진과 영수증 첨부", f.proof ? "soft" : "")}</div>
  ${memo("message", "후배의 한마디", f.message)}
  ${check("split", "여러 동문의 분할 후원을 허용합니다.", f.split)}
  ${check("consent", "반환 조건, 신청 글 공개 및 후원자에게 계좌를 제공하는 절차를 확인했습니다.", f.consent)}
  ${errorBox}${act("post", "지원 신청하기 · " + cash(s.total))}
  ${note("체험 계좌를 사용합니다. 메시지에 실제 개인정보를 적지 마세요.")}</div>`
  );
}

// 한 신청에 여러 후원이 연결된다. 예약 금액은 송금 완료 표시 전까지 집계하지 않는다.
function progress() {
  const p = state.post,
    s = item();
  const status = !left() ? "지원 완료" : p.hold ? "송금 진행 중" : paid() ? "일부 후원" : "매칭 대기";
  return `<div class="ticket"><div class="row"><span class="tag">${s.detail}</span><b class="eyebrow">${status}</b></div>
  <p>${s.route}</p>
  <div class="row"><small>${left() ? "남은 금액" : "후원 금액"}</small><strong class="big">${cash(left() || paid())}</strong></div>
  <div class="progress"><i style="width:${(100 * paid()) / s.total}%"></i></div>
  <div class="row"><small>신청 ${cash(s.total)}</small><small>송금 표시 ${p.gifts.length}회</small></div></div>`;
}
function bubble(label, text, reverse = false) {
  return `<div class="${reverse ? "reply" : ""}"><div class="bubble-label">${label}</div><div class="bubble">${esc(text)}</div></div>`;
}
function conversation() {
  const p = state.post;
  return (
    bubble("후배의 한마디", p.message || "응원해 주셔서 감사합니다.") +
    p.gifts
      .map((g, i) =>
        bubble(
          `${g.anon ? "익명" : "체험"} 선배 ${i + 1} · ${cash(g.amount)}`,
          g.text || "후원에 참여했습니다.",
          true,
        ),
      )
      .join("") +
    (p.reply ? bubble("후배의 감사 인사", p.reply) : "")
  );
}
function mine() {
  const p = state.post;
  if (!p)
    return (
      title("내 요청") +
      `<div class="stack">${note("아직 신청한 내역이 없습니다.")}${act("student", "지원 신청하기")}</div>`
    );
  return (
    title("내 요청") +
    `<div class="stack">
  ${state.page === "wait" ? '<div class="notice">신청을 게시했습니다. 이제 졸업생 화면에서 이 신청을 후원해 보세요.</div>' : ""}
  ${progress()}
  ${
    left()
      ? act(
          "support",
          p.hold
            ? "후원 예약 이어보기"
            : paid()
              ? "다음 선배로 남은 금액 후원하기"
              : "졸업생으로 이 신청 후원하기",
        )
      : `<div class="notice">후원자가 송금 완료를 표시했습니다. 실제 서비스에서는 본인 은행 앱에서 입금 내역을 확인합니다.</div>${act("thanks", p.reply ? "감사 인사 수정하기" : "감사 인사 남기기 (선택)")}`
  }
  ${conversation()}
  ${!left() ? act("thread", "선후배가 나눈 마음 보기", "soft") : ""}
  ${!p.hold && !paid() ? act("toggle", p.split ? "분할 후원 허용 해제" : "분할 후원 허용", "") + act("cancelPost", "신청 취소", "text") : ""}
  ${p.reply ? act("deleteReply", "감사 인사 삭제", "text") : ""}
  </div>`
  );
}
function donate() {
  const p = state.post;
  return (
    title("동문 후원하기") +
    `<div class="stack">${progress()}
  ${bubble("후배의 한마디", p.message)}${act("detail", icon("photo", 18) + "신청 증빙 보기", "")}
  ${
    p.split
      ? `<label class="group" for="amount">이번에 후원할 금액 (원)</label>
  <div class="field"><input inputmode="numeric" maxlength="12" id="amount" value="${state.amount.toLocaleString("ko-KR")}" autocomplete="off"><button class="action" data-act="full">전액</button></div>
  <div class="options"><button data-act="half">절반</button><button data-act="add:1000">+1,000원</button><button data-act="add:5000">+5,000원</button></div>
  <small id="rest"></small>`
      : note("후배가 전액 후원만 허용한 신청입니다.")
  }
  ${errorBox}${act("hold", "후원 예약하기")}
  ${note("예약 후 15분 안에 계좌를 확인해 주세요. 계좌를 열기 전까지는 예약을 취소할 수 있습니다.")}</div>`
  );
}
function extra() {
  if (!$("#rest")) return;
  const rem = left() - state.amount;
  const valid = state.amount > 0 && rem >= 0;
  $("#rest").textContent = !valid
    ? "1원부터 " + cash(left()) + "까지 입력해 주세요."
    : rem
      ? "다음 선배가 후원할 수 있는 금액은 " + cash(rem) + "입니다."
      : "남은 금액을 모두 후원합니다.";
  $('[data-act="hold"]').disabled = !valid;
  $('[data-act="hold"]').textContent = valid ? cash(state.amount) + " 후원 예약하기" : "후원 예약하기";
}
function reserve() {
  const h = state.post.hold;
  return (
    title("후원 예약") +
    `<div class="stack">
  <div class="box"><div class="row"><strong>예약한 금액</strong><b class="number">${cash(h.amount)}</b></div><hr>
  <div class="row"><small>계좌 확인까지 남은 시간</small><em id="clock"></em></div></div>
  ${memo("cheer", "선배의 한마디 (선택)", h.text)}
  ${check("anon", "익명으로 응원하기", h.anon)}
  <p class="notice">지금은 예약을 취소할 수 있습니다. 계좌를 확인하면 송금이 끝날 때까지 다른 선배의 예약이 잠시 멈춥니다.</p>
  ${act("account", "체험 계좌 확인하기")}${act("release", "예약 취소", "text")}</div>`
  );
}
function transfer() {
  const h = state.post.hold;
  return (
    title("송금 안내") +
    `<div class="stack">
  <div class="ticket center"><span class="tag">체험 전용</span><h3>연습은행 · 체험 후배</h3>
  <p>••• – •••• – ••••</p><hr><strong>송금할 총액</strong><div class="big">${cash(h.amount)}</div></div>
  <p>실제 후원자는 은행 앱에서 이체한 다음 이 화면으로 돌아와 송금 완료를 표시합니다.</p>
  <div class="notice">체험판에서는 이체를 생략합니다. 실제 돈은 이동하지 않습니다.</div>
  ${act("confirm", "송금 완료 표시하기")}</div>`
  );
}
function sent() {
  const p = state.post;
  return (
    title("후원 내역") +
    `<div class="stack">
  ${ok("송금 완료를 표시했습니다", cash(p.gifts.at(-1).amount) + " · 체험용 송금")}
  ${progress()}
  ${left() ? act("support", "다음 선배로 " + cash(left()) + " 후원하기") : act("thanks", "후배로 돌아가 감사 인사 남기기")}
  ${act("mine", "재학생 화면에서 확인하기", "")}${conversation()}</div>`
  );
}
function thankForm() {
  return (
    title("감사 인사") +
    `<div class="stack">${conversation()}
  ${memo("response", "후원 감사 메시지", state.thanksDraft)}
  ${note("이 글은 이 체험 화면에서만 보입니다. 실제 후원자에게 전송되지 않습니다.")}
  ${errorBox}${act("saveReply", "감사 인사 게시하기")}${act("mine", "내 요청으로", "text")}</div>`
  );
}
function thread() {
  return (
    title("선후배가 나눈 마음") +
    `<div class="stack"><div class="row"><span class="tag">체험 대화 · ${item().item}</span><strong class="number">${cash(paid())}</strong></div>
  ${conversation()}${act("stories", "실제 대화 6건 보기", "soft")}${act("reset", "다시 체험하기", "")}</div>`
  );
}
function archiveList() {
  return `<div class="list">${archive.map(([id, k, v], i) => row("capture:" + i, samples[k].kind, `#${id}　${samples[k].item} · ${cash(v)}`)).join("")}</div>`;
}
function stories() {
  return (
    title("선후배가 나눈 마음") +
    (state.post && !left()
      ? row("thread", "chat", "내 체험 대화", cash(paid()) + " · 이 화면에서만 보입니다.")
      : "") +
    `<p>총회에 참석한 후배와 동문이 실제로 주고받은 글입니다.</p>${archiveList()}
    ${note("공개에 동의한 여섯 건의 운영 화면을 담았습니다.")}${link(dashboard, "운영 결과 보고서")}`
  );
}
function capture(i) {
  const id = archive[i][0],
    src = `../screenshots/support-${id}.png`;
  openSheet(
    `실제 대화　${i + 1} / 6`,
    `<a href="${src}" target="_blank" rel="noopener"><img alt="${samples[archive[i][1]].item} #${id} 신청과 응원 원본 크게 보기" class="capture" src="${src}"></a>
  <div class="pair">${act("capture:" + ((i + 5) % 6), "이전", "")}${act("capture:" + ((i + 1) % 6), "다음 대화")}</div>`,
  );
}
// 한 손으로 공개 대화를 넘길 수 있게 하되 세로 스크롤과 확대 동작은 보존한다.
let touch;
sheet.addEventListener(
  "touchstart",
  (e) => {
    touch = e.touches.length === 1 && e.target.matches(".capture") ? e.touches[0] : null;
  },
  { passive: true },
);
sheet.addEventListener(
  "touchend",
  (e) => {
    if (!touch || !e.target.matches(".capture")) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    const dy = e.changedTouches[0].clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (e.cancelable) e.preventDefault();
    sheet.querySelectorAll('[data-act^="capture:"]')[dx < 0 ? 1 : 0]?.click();
  },
  { passive: false },
);
function alerts() {
  state.unread = false;
  $(".dot")?.remove();
  openSheet(
    "알림",
    state.events.length
      ? state.events.map((s) => `<div class="notice">${s}</div>`).join("") + act("mine", "내 요청 보기")
      : note("아직 새 알림이 없습니다. 신청과 후원 소식을 여기에 표시합니다.") +
          act("guide", "이용 안내 보기"),
  );
}
function menuSheet() {
  openSheet(
    "모바일 체험판",
    `<div class="list">${row("student", "person", "재학생으로 보기") + row("support", "cap", "졸업생으로 보기") + row("help", "help", "체험 안내") + row("reset", "reset", "처음부터 다시 체험하기")}</div>${link(presentation, "12단계 서비스 흐름")}${link(dashboard, "운영 대시보드")}`,
  );
}
function help() {
  openSheet(
    "체험 안내",
    `<p>한 대의 휴대폰에서 학생과 동문의 역할을 바꿔 보세요. 상단 메뉴를 누르면 언제든 역할을 바꿀 수 있습니다.</p>
  <div class="notice">예시 증빙과 체험 계좌를 사용합니다. 입력한 내용은 전송되지 않으며 새로고침하면 사라집니다.</div>
  ${act("student", "재학생으로 신청하기")}${act("support", "졸업생으로 후원하기", "soft")}${link(presentation, "12단계 서비스 흐름")}${act("reset", "체험 초기화", "text")}`,
  );
}

// 계좌 열람 전의 예약만 만료한다. 화면이 백그라운드에 있던 시간도 포함한다.
function tick() {
  const h = state.post?.hold;
  if (!h || h.open) return;
  const seconds = Math.ceil((h.until - Date.now()) / 1000);
  if (seconds <= 0) {
    state.post.hold = null;
    go("donate", true);
    notify("예약 시간이 끝났습니다.");
  } else if ($("#clock")) {
    $("#clock").textContent = [Math.floor(seconds / 60), seconds % 60]
      .map((v) => String(v).padStart(2, "0"))
      .join(":");
  }
}
setInterval(tick, 1000);
document.addEventListener("visibilitychange", tick);
function sponsor() {
  if (!state.post) {
    openSheet(
      "후원할 신청 선택",
      `<p>먼저 올라온 예시 신청을 선택하거나 재학생으로 직접 작성해 보세요.</p>
    <div>${samples.map((s, i) => row("sample:" + i, s.kind, s.item + " · " + cash(s.total), s.route)).join("")}</div>${act("student", "직접 신청 작성하기", "soft")}`,
    );
    return;
  }
  if (!left()) return go("sent");
  const h = state.post.hold;
  if (h) return go(h.open ? "transfer" : "reserve");
  state.amount = left();
  go("donate");
}
function setAmount(value) {
  state.amount = value;
  $("#amount").value = value ? value.toLocaleString("ko-KR") : "";
  extra();
}
document.addEventListener("input", (e) => {
  const { id, value, checked } = e.target;
  if (id === "message") state.form.message = value;
  if (id === "split" || id === "consent") state.form[id] = checked;
  if (id === "cheer") state.post.hold.text = value;
  if (id === "anon") state.post.hold.anon = checked;
  if (id === "response") state.thanksDraft = value;
  if (id === "amount") {
    const n = value.slice(e.target.selectionStart).replace(/\D/g, "").length;
    setAmount(Number(value.replace(/\D/g, "")));
    if (n) {
      const v = e.target.value;
      let pos = v.length,
        rest = n;
      while (pos && rest) {
        pos--;
        if (v[pos] !== ",") rest--;
      }
      e.target.setSelectionRange(pos, pos);
    }
  }
});

function run(id) {
  const p = state.post,
    f = state.form;
  if (p?.hold && !p.hold.open && Date.now() >= p.hold.until) return tick();
  const [cmd, arg] = id.split(":");
  switch (cmd) {
    case "home":
    case "guide":
    case "mine":
    case "stories":
    case "thanks":
    case "thread":
      return go(cmd);
    case "back":
      return back();
    case "alerts":
      return alerts();
    case "close":
      return closeSheet();
    case "menu":
      return menuSheet();
    case "help":
      return help();
    case "reset":
      return openSheet(
        "처음부터 다시 시작할까요?",
        note("작성한 글과 체험 중인 후원 내역을 모두 지웁니다.") +
          act("fresh", "다시 시작하기") +
          act("close", "계속 체험하기", ""),
      );
    case "fresh":
      state = initial();
      go("home");
      return notify("체험을 초기화했습니다.");
    case "student":
      return go(p ? "mine" : state.verified ? "apply" : "student");
    case "verify":
      state.verified = true;
      log("예시 학적 인증을 마쳤습니다.");
      return go("apply", true);
    case "kind":
      state.form = draft(Number(arg));
      return render();
    case "proof":
      f.proof = !f.proof;
      $('[data-act="proof"]').classList.toggle("soft", f.proof);
      $('[data-act="proof"]').innerHTML = f.proof
        ? icon("check", 18) + "현장 사진 · 영수증 첨부 완료"
        : icon("photo", 18) + "예시 사진과 영수증 첨부";
      $(".error").hidden = true;
      return notify(f.proof ? "예시 자료 두 건을 첨부했습니다." : "첨부를 취소했습니다.");
    case "post":
      if (!f.proof) return fail("현장 사진과 영수증 예시를 첨부해 주세요.");
      if (!f.message.trim()) return fail("후배의 한마디를 입력해 주세요.");
      if (!f.consent) return fail("신청 조건을 확인해 주세요.");
      state.post = posted(f);
      log("지원 신청을 게시했습니다.");
      return go("wait", true);
    case "toggle":
      p.split = !p.split;
      return go("mine", true);
    case "cancelPost":
      return openSheet(
        "신청을 취소할까요?",
        act("withdraw", "신청 취소하기") + act("close", "신청 유지하기", ""),
      );
    case "withdraw":
      state.post = null;
      state.form = draft();
      log("신청을 취소했습니다.");
      return go("mine", true);
    case "support":
      return sponsor();
    case "sample":
      state.post = posted({ ...draft(Number(arg)), proof: true, consent: true });
      previous = [];
      state.amount = left();
      return go("donate", true);
    case "detail":
      return openSheet(
        "신청 증빙",
        `<div class="panel"><span class="tag">체험용 영수증</span><p>${item().route}</p><hr><div class="row">${item().detail}<b>${cash(item().total)}</b></div></div><div class="box">${icon("photo")}<p>현장 사진 첨부 완료</p>${note("실제 신청자의 사진이나 결제 내역은 제공하지 않습니다.")}</div>${act("close", "확인")}`,
      );
    case "full":
      return setAmount(left());
    case "half":
      return setAmount(Math.ceil(left() / 2));
    case "add":
      return setAmount(Math.min(left(), (state.amount === left() ? 0 : state.amount) + Number(arg)));
    case "hold":
      if (p.hold || state.amount < 1 || state.amount > left() || (!p.split && state.amount !== left()))
        return fail("후원 금액을 확인해 주세요.");
      p.hold = {
        amount: state.amount,
        until: Date.now() + 900000,
        open: false,
        text: p.gifts.length ? "함께 응원합니다. 돌아가는 길도 조심하세요!" : say,
        anon: true,
      };
      return go("reserve", true);
    case "release":
      p.hold = null;
      go("donate", true);
      return notify("예약을 취소했습니다.");
    case "account":
      p.hold.open = true;
      return go("transfer", true);
    case "confirm":
      return openSheet(
        "송금 완료 확인",
        `<div class="box center">송금할 총액<div class="big">${cash(p.hold.amount)}</div></div>
      <p>후배에게 송금 완료로 표시할까요? 체험판에서는 실제 이체가 발생하지 않습니다.</p>
      ${act("finish", "네, 송금 완료로 표시합니다")}${act("close", "돌아가기", "")}`,
      );
    case "finish": {
      if (!p?.hold?.open) return;
      const { amount, text, anon } = p.hold;
      p.gifts.push({ amount, text: text.trim(), anon });
      p.hold = null;
      log(
        cash(amount) +
          " 송금 완료가 표시됐습니다." +
          (left() ? " 남은 금액은 " + cash(left()) + "입니다." : " 지원이 완료됐습니다."),
      );
      return go("sent", true);
    }
    case "saveReply":
      if (!state.thanksDraft.trim()) return fail("감사 인사를 작성해 주세요.");
      p.reply = state.thanksDraft.trim();
      log("감사 인사를 남겼습니다.");
      return go("thread", true);
    case "deleteReply":
      p.reply = "";
      state.thanksDraft = "";
      return go("mine", true);
    case "capture":
      return capture(Number(arg));
  }
}
document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-act]");
  if (target) run(target.dataset.act);
  else if (e.target === overlay) closeSheet();
});
// 1회분의 탐색 기록만 두고, 완료된 송금을 브라우저 뒤로 가기로 다시 제출하지 않는다.
if (location.protocol.startsWith("http")) {
  const armBack = () => {
    if (!history.state?.app) history.pushState({ app: true }, "");
  };
  document.addEventListener("click", () => {
    if (!overlay.hidden || state.page !== "home") armBack();
  });
  window.addEventListener("popstate", () => {
    if (history.state?.app) return;
    if (overlay.hidden && state.page === "home") return history.back();
    armBack();
    if (!overlay.hidden) closeSheet();
    else back();
  });
}
document.addEventListener("keydown", (e) => {
  if (!overlay.hidden && sheet.querySelector(".capture") && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    sheet.querySelectorAll('[data-act^="capture:"]')[e.key === "ArrowRight" ? 1 : 0].click();
  }
  if (e.key === "Tab" && !overlay.hidden) {
    const targets = sheet.querySelectorAll("button:not(:disabled),a[href]");
    if ((document.activeElement === targets[0] || document.activeElement === sheet) && e.shiftKey) {
      e.preventDefault();
      targets[targets.length - 1]?.focus();
    } else if (document.activeElement === targets[targets.length - 1] && !e.shiftKey) {
      e.preventDefault();
      targets[0]?.focus();
    }
  }
  if (e.key === "Escape") {
    if (!overlay.hidden) closeSheet();
    else if (state.page !== "home") back();
  }
});
render();
