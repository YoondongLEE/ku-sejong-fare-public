// 한 문서에서 확보한 학적 필드와 점수의 공통 형식을 정의한다.
import { type Scan, type Reading, scoredText } from "./readings.ts";

// 하나의 증빙에서 나온 행과 전체 페이지를 함께 넘겨 잘못된 조합을 방지한다.
export type ScoredField = NonNullable<ReturnType<typeof scoredText>>;
export interface GradeFields {
  scan: Scan;
  readings: Reading[];
  pages: (ScoredField | undefined)[];
  person: ScoredField;
  status: ScoredField;
  id: ScoredField;
  original: ScoredField;
  name: string;
  graduate: boolean;
}
export const validNumber = /^(19|20)\d{8}$/;
export const minimumScore = (v: ScoredField) =>
  v.s.length ? Math.min(...v.scores) : -1;
