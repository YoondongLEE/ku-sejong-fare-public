// 운영 사이트 전용 누적 방문 표시. 개인 식별자 없이 이 탭의 최근 접속 시각만 기억한다.
(() => {
  if (location.origin !== document.currentScript?.dataset.origin || window.top !== window) return;
  const root = document.getElementById("app");
  if (!root) return;
  const key = "ku-last-visit";
  const now = Date.now();
  let count = performance.getEntriesByType("navigation")[0]?.type === "navigate";
  try {
    const prior = Number(sessionStorage.getItem(key));
    count = !prior || now - prior >= 1800000;
    sessionStorage.setItem(key, String(now));
  } catch { /* 탭 저장 기능이 차단된 경우 새 탐색만 집계한다. */ }

  // 메인 화면이 늦게 로드되거나 다른 메뉴에서 돌아와도 한 줄만 표시한다.
  let total = 0;
  function render() {
    const credits = root.querySelector("footer .service-credits");
    if (!credits || !total) return;
    let line = credits.querySelector("[data-visit-count]");
    if (!line) {
      line = document.createElement("p");
      line.dataset.visitCount = "";
      line.style.cssText = "margin:14px 0 0;font-size:13px;font-variant-numeric:tabular-nums";
      credits.append(line);
    }
    const text = "누적 방문 " + total.toLocaleString("ko-KR") + "회";
    if (line.textContent !== text) line.textContent = text;
  }

  async function sync(add) {
    try {
      const res = await fetch("/api/visits", {
        method: add ? "POST" : "GET", headers: { "X-Visit": "1" },
        credentials: "omit", cache: "no-store", referrerPolicy: "same-origin",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return;
      const { visits } = await res.json();
      if (Number.isSafeInteger(visits) && visits > total) {
        total = visits;
        render();
      }
    } catch { /* 집계 실패 시 기존 화면을 유지한다. */ }
  }
  new MutationObserver(render).observe(root, { childList: true, subtree: true });
  sync(count);
  // 화면이 다시 활성화되면 표시값만 갱신한다.
  let last = now;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - last > 60000) {
      last = Date.now();
      sync(false);
    }
  });
})();
