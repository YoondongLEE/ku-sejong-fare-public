// 탭 전환과 뒤로 가기 캐시 양쪽에서 민감한 미리보기를 지운다.
// close는 진행 중인 요청의 세대 번호도 바꿔 늦은 응답이 화면을 다시 열지 못하게 한다.
import { onBeforeUnmount, onMounted } from "vue";

export function useSensitivePreview(close: () => void) {
  function onVisibility() {
    if (document.hidden) close();
  }
  onMounted(() => {
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", close);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", close);
    close();
  });
}
