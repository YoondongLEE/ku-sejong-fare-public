"use strict";

// 공개 동의를 받아 README에 실은 여섯 화면의 내용만 사용한다.
// 연락처, 회원 식별자, 운영 DB 연결 없이 이 목록 하나에서 대화와 방명록을 만든다.
function createCommunity({ icon, bubble, cash, esc }) {
  const conversations = [
    {
      id: 371,
      direction: "오는 길",
      method: "고속버스 · 기차",
      amount: 20200,
      student: "응용수리과학부 23학번",
      request: "선배님들의 따뜻한 지원에 정말 감사드립니다. 덕분에 추위에서 버틸 수 있었습니다!",
      sponsor: "의학과 95학번",
      message: "후배님! 추운 날씨에도 불구하고 너무 수고 많으셨고 자랑스럽습니다!",
      thanks:
        "선배님 정말 감사합니다. 덕분에 집에도 따뜻하게 갈 수 있었네요. 날이 정말 추우니 몸 조심 하시길 바랍니다!",
    },
    {
      id: 357,
      direction: "식비",
      method: "실비",
      amount: 7800,
      student: "인공지능사이버보안학과 26학번",
      request: "전날 한 끼도 안 먹고 총회 참석 후 아침으로 샌드위치랑 커피 한 잔 먹었습니다 고맙습니다 ㅠㅠ",
      sponsor: "전자및정보공학과 18학번",
      message: "고생했습니다! 자랑스러워요 밥 잘챙겨먹어요!",
      thanks: "감사합니다 선배님 어제를 계기로 학교에 자부심을 느끼고 있습니다!",
    },
    {
      id: 368,
      direction: "숙박비",
      method: "실비",
      amount: 50000,
      student: "빅데이터사이언스학부 26학번",
      request: "학생총회 너무 가고싶어서\n전날부터 방잡고 참석했습니다!!\n선배님들 감사합니다",
      sponsor: "의학과 95학번",
      message: "후배님! 추운 날씨에 너무 수고 많으셨습니다. 자랑스럽습니다!\n고대 화이팅!",
    },
    {
      id: 430,
      direction: "귀가",
      method: "기차",
      amount: 34200,
      student: "글로벌학부 26학번",
      request:
        "선배님들 덕분에 총회 잘 마무리 할 수 있었습니다! 저도 선배님들처럼 따뜻한 선배가 되어 후배들에게 베풀겠습니다. 감사합니다",
      sponsor: "영미학전공 18학번",
      message: "추운날씨에 고생많으셨습니다.",
      thanks: "감사합니다 저도 꼭 그 마음 베풀겠습니다",
    },
    {
      id: 350,
      direction: "식비",
      method: "실비",
      amount: 32900,
      student: "전자기계융합공학과 26학번",
      request:
        "밥도 못먹고 총회 끝날때까지 엄청 추웠는데 선배님들 덕분에 밥도 먹을수 있게 되어서 정말정말 감사합니다",
      sponsor: "의학과 95학번",
      message: "후배님! 추운 날씨에도 너무 수고 많았습니다. 고대 화이팅!!",
      thanks: "고대 화이팅!!!!!!!!!",
    },
    {
      id: 330,
      direction: "숙박비",
      method: "실비",
      amount: 66000,
      student: "전자기계융합공학과 23학번",
      request: "성원에 감사드립니다. 받은 은혜는 잊지 않고 후배에게 이어가겠습니다. 정말 감사드립니다.",
      sponsor: "의학과 95학번",
      message: "후배님 정말 수고 많으셨고 감사합니다.",
    },
  ];

  function entry(c) {
    return `<article class="memory" aria-labelledby="request-${c.id}">
      <h3 id="request-${c.id}"><span class="code">#${c.id}</span><b>${c.direction}</b><span>${c.method}</span><strong>${cash(c.amount)}</strong></h3>
      ${bubble(`후배 <span>· ${esc(c.student)}</span>`, c.request)}
      ${bubble(esc(c.sponsor) + " 선배님", c.message, true)}
      ${c.thanks ? bubble("후배의 감사 인사", c.thanks) : ""}
    </article>`;
  }

  // 실제 방명록의 문장 장식을 사용하고, 같은 학과와 학번도 별도 응원 글로 둔다.
  const laurel = `<svg viewBox="0 0 76 40" fill="currentColor">
    <path d="M75 37Q44 36 17 9" fill="none" stroke="currentColor" stroke-width="1.1"/>
    <path d="M24 16Q14 14 8 1Q20 4 24 16M34 23Q27 14 30 5Q38 14 34 23M43 28Q38 16 43 11Q48 20 43 28M54 33Q50 23 55 17Q60 27 54 33M65 35Q62 27 69 21Q71 30 65 35M34 23Q22 27 13 20Q23 17 34 23M44 29Q33 35 24 29Q32 26 44 29M55 33Q45 41 36 37Q44 32 55 33M65 35Q59 41 50 40Q56 35 65 35"/>
  </svg>`;
  const perPage = 3;
  const pages = Math.ceil(conversations.length / perPage);

  function page(n) {
    const offset = n * perPage;
    return `<div class="book-page" role="group" aria-label="방명록 ${n + 1}쪽" ${n ? "hidden" : ""}>
     <ol start="${offset + 1}">${conversations
       .slice(offset, offset + perPage)
       .map(
         (c, i) => `<li>
       <div class="signature"><i>${String(offset + i + 1).padStart(3, "0")}</i>${esc(c.sponsor)} 선배님</div>
       <p>${esc(c.message)}</p></li>`,
       )
       .join("")}</ol>
     <span class="folio" aria-hidden="true">${n + 1}</span></div>`;
  }

  function guestbook() {
    return `<section id="guestbook" aria-labelledby="book-title" tabindex="-1">
      <div class="crest" aria-hidden="true">${laurel}<img src="../../public/korea-university.png" width="25" alt="">${laurel}</div>
      <h2 id="book-title">함께해 주신 선배님들</h2>
      <p>후배들의 발걸음에 마음을 보태 주셔서 감사합니다.</p>
      <div class="binding">
        <div class="bookmark" aria-hidden="true">✦</div>
        <div class="book-paper">${Array.from({ length: pages }, (_, n) => page(n)).join("")}</div>
      </div>
      <div class="book-pager">
        <button data-turn="-1" aria-label="방명록 이전 쪽" aria-disabled="true">${icon("left", 18)}</button>
        <span aria-live="polite" aria-atomic="true">1 / ${pages}쪽</span>
        <button data-turn="1" aria-label="방명록 다음 쪽" aria-disabled="false">${icon("right", 18)}</button>
      </div>
      <p class="selection">공개 대화 여섯 건에 담긴 선배님들의 응원입니다.</p>
    </section>`;
  }

  function turn(step) {
    const book = document.querySelector("#guestbook");
    if (!book) return;
    const leaves = [...book.querySelectorAll(".book-page")];
    const next = leaves.findIndex((el) => !el.hidden) + step;
    if (next < 0 || next >= leaves.length) return;
    leaves.forEach((el, n) => {
      el.hidden = n !== next;
    });
    book.querySelector(".book-pager span").textContent = `${next + 1} / ${pages}쪽`;
    book.querySelector('[data-turn="-1"]').setAttribute("aria-disabled", String(next === 0));
    book.querySelector('[data-turn="1"]').setAttribute("aria-disabled", String(next === pages - 1));
  }
  function jump() {
    const book = document.querySelector("#guestbook");
    if (!book) return;
    book.focus({ preventScroll: true });
    book.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  // 쪽 이동은 방명록 안에서만 처리한다. 대화 영역의 세로 스크롤은 그대로 둔다.
  let start;
  document.addEventListener(
    "touchstart",
    (e) => {
      start = e.touches.length === 1 && e.target.closest(".binding") ? e.touches[0] : null;
    },
    { passive: true },
  );
  document.addEventListener("touchcancel", () => {
    start = null;
  });
  document.addEventListener(
    "touchend",
    (e) => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("#guestbook") && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      turn(e.key === "ArrowRight" ? 1 : -1);
    }
  });
  document.addEventListener("click", (e) => {
    const control = e.target.closest("[data-turn]");
    if (control) turn(Number(control.dataset.turn));
  });

  function feed(atHome, local = "") {
    const heading = atHome ? "h2" : "h1";
    return `<section class="archive" aria-label="선후배가 나눈 마음">
      <div class="feed-title">
        ${atHome ? "" : `<button class="return" data-act="back" aria-label="뒤로">${icon("left")}</button>`}
        <${heading}>선후배가 나눈 마음</${heading}>
        <button class="book-link" data-act="book" aria-controls="guestbook">${icon("guide", 17)}방명록</button>
      </div>
      ${local}
      ${conversations.map(entry).join("")}
    </section>${guestbook()}`;
  }
  return { feed, jump };
}
