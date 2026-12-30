/**
 * 판독기 공통 진입점. 운영에서는 서버가 가져온 증빙만 검사한다.
 * screen → visionCandidates → visionDecision 순으로 1차 판독, 재판독 대상 선정,
 * 최종 대조를 수행한다. issue가 비어 있어도 DB의 중복·권한 검사는 별개다.
 */
export { inWindow, screen } from "./screening/primary.ts";
export { visionCandidates, visionDecision } from "./screening/vision.ts";
