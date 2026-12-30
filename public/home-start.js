// 공개 홈 요약만 한 번 먼저 요청한다. 회원 조회나 저장소는 사용하지 않는다.
(() => {
  const { origin, api } = document.currentScript.dataset;
  if (location.pathname !== "/" || origin !== location.origin ||
      !api?.startsWith("https://") || window.kuHomeRequest !== undefined) return;
  const url = api + "/summary";
  window.kuHomeRequest = {
    url,
    started: performance.now(),
    response: fetch(url, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(35000),
    }).catch(() => null),
  };
})();
