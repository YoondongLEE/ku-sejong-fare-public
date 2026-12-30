// 이 행사에서만 첫 ID를 테스트에 사용했다. 링크와 API에는 항상 원래 ID를 쓴다.
export function requestNumber(
  id: number,
  origin = import.meta.env?.VITE_ORIGIN,
) {
  const firstId = origin === "https://ku-sejong-fare.pages.dev" ? 2 : 1;
  if (id < firstId) return "테스트";
  return "#" + String(id - firstId + 1).padStart(3, "0");
}
