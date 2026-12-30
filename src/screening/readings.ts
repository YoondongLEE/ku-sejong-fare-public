// 모든 판독 경로가 같은 점수 기준과 글자별 신뢰도 계산을 사용한다.

export type Verdict = { issue: string; checkNumber?: string };
export const compact = (s: string) => s.normalize("NFC").replace(/\s/g, "");
export const issue = (issue: string): Verdict => ({ issue });

// Token scores come only from the authenticated worker. Every reading is of
// the same file. Never join partial strings from different readings.
export type Reading = { text: string; confidence: number; scores?: number[] };
export type Scan = Reading & {
  variants?: Reading[];
  academicBest?: Reading;
  scroll?: Reading[];
  certificateRows?: Reading[];
  portal?: {
    grade: string;
    desktop: boolean;
    name: Reading;
    status: Reading;
    original: Reading;
    digits: Reading;
    program?: Reading;
    nameCell?: Reading[];
    nameWide?: Reading[];
    monitor?: Reading;
  };
  focus?: {
    row?: Reading[];
    value?: Reading[];
    word?: Reading[];
    normal?: Reading[];
  };
};
export const minimum = 88;
export const agreedNameMinimum = 80;

// 문자열을 정리할 때 글자와 신뢰도 점수의 위치를 일치시킨다.
export function scoredText(pass: Reading, limit = 12000) {
  if (
    !pass ||
    typeof pass?.text !== "string" ||
    pass.text.length > limit ||
    !Array.isArray(pass.scores) ||
    pass.scores.length > limit ||
    pass.scores.some((x) => !Number.isFinite(x) || x < 0 || x > 100)
  )
    return;
  const words = pass.text.match(/\S+/g) ?? [];
  if (words.length !== pass.scores.length) return;
  let s = "";
  const scores: number[] = [];
  for (const [i, word] of words.entries()) {
    const normalized = compact(word);
    s += normalized;
    for (let j = 0; j < normalized.length; j++) scores.push(pass.scores[i]);
  }
  return { s, scores };
}
