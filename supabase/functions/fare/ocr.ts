// 선택적 보조 판독이 실패해도 직접 검토할 수 있도록 빈 결과를 돌려준다.
// Manual review remains authoritative even if a provider is introduced later.
export interface Reader {
  compare(jpeg: Uint8Array): Promise<string[]>;
}

// 판독기와 사용 한도가 모두 준비된 경우에만 보조 근거를 조회한다.
export async function hints(
  image: Uint8Array,
  provider?: Reader,
  charge?: () => Promise<boolean>,
) {
  try {
    if (provider && charge && (await charge()))
      return await provider.compare(image);
  } catch {}
  return [];
}
