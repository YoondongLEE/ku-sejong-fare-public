// 학번 후보가 서로 다를 때 원본 행과 신뢰도를 대조한다.
import { type GradeFields, validNumber, minimumScore } from "./gradeFields.ts";
import { compact, issue, minimum, type Reading } from "./readings.ts";
import { confirmsProfileName, studentNumbers } from "./profile.ts";

// 숫자 전용 판독과 원본 행이 다를 때도 새 번호를 만들지 않는다.
// 번호가 불확실하면 후속 단계에서 누락 사유를 함께 보고할 수 있도록 남겨 둔다.
export function resolveGradeNumber(fields: GradeFields) {
  const {
    scan,
    readings,
    pages,
    person,
    status,
    id,
    original,
    name,
    graduate,
  } = fields;
  const p = scan.portal!;
  if (
    validNumber.test(original.s) &&
    validNumber.test(id.s) &&
    original.s !== id.s
  ) {
    // A digits-only crop can misread one character even when the original
    // row and both page models agree. Keep the original number intact for
    // the server's exact member comparison. Never synthesize a number.
    if (minimumScore(id) < minimum) {
      const agreesWithRow = (pass: Reading | undefined) => {
        if (!pass || !confirmsProfileName(pass, name, original.s)) return false;
        const page = compact(pass.text);
        const start = page.indexOf("기본정보");
        const at = page.indexOf(original.s);
        const prefix = page.slice(start + 4, at);
        const badge = page.slice(at + 10).replace(/^[^\d]{0,4}/u, "");
        return (
          at > start + 4 &&
          at === page.lastIndexOf(original.s) &&
          !/학과|전공|계좌번호|주민등록번호|개인정보변경/u.test(prefix) &&
          badge.startsWith(p.grade) &&
          badge
            .slice(p.grade.length)
            .replace(/^[_:：]?/u, "")
            .startsWith(status.s)
        );
      };
      if (
        graduate ||
        p.desktop ||
        minimumScore(original) < minimum ||
        person.s !== name ||
        minimumScore(person) < minimum ||
        minimumScore(status) < minimum ||
        [...original.s].filter((digit, i) => digit !== id.s[i]).length !== 1 ||
        !agreesWithRow(scan.academicBest) ||
        !readings.slice(0, 2).some(agreesWithRow) ||
        readings.some((pass) => {
          const ids = studentNumbers(pass);
          return ids.length > 1 || ids.some((n) => n !== original.s);
        })
      )
        return issue("학번 판독 결과 불일치 · 숫자 칸 확인 필요");
    } else {
      // The sparse Korean OCR row is also one of the page variants.
      // Only trust the isolated digits when the other page models read the
      // same complete number in the profile. Never generate or guess digits.
      // Spacing, photo noise and the grade icon can separate OCR lines.
      // Bind each vote to the profile, before its department field. The
      // submitted number must still match in the database before approval.
      const supports = (v: typeof person | undefined) => {
        if (!v) return false;
        const basic = v.s.indexOf("기본정보");
        const at = v.s.indexOf(id.s);
        const prefix = v.s.slice(Math.max(0, basic + 4), at);
        const after = v.s.slice(at + 10, at + 36);
        return (
          at >= 0 &&
          at > basic &&
          at !== 0 &&
          at === v.s.lastIndexOf(id.s) &&
          !/\d/.test(v.s[at - 1]) &&
          !/학과[\/／]?전공|계좌번호|주민등록번호/.test(prefix) &&
          prefix.slice(-100).includes(name) &&
          (!/^\d/.test(after) || after.startsWith(p.grade)) &&
          (after.includes(p.grade) || after.includes(status.s))
        );
      };
      if (
        minimumScore(original) >= minimum ||
        pages.some(
          (v) =>
            v &&
            [
              ...v.s.matchAll(/(?:^|\D)((?:19|20)\d{8})(?=\d{1,2}학[년기])/gu),
            ].some(
              (m) =>
                m[1] !== id.s &&
                v.scores
                  .slice(m.index! + m[0].length - 10, m.index! + m[0].length)
                  .every((x) => x >= minimum),
            ),
        )
      )
        return issue("학번 판독 결과 불일치 · 서로 다른 고신뢰 학번");
      if (
        !scan.academicBest ||
        !supports(pages[3]) ||
        !pages.slice(0, 2).some(supports)
      )
        return issue("학번 판독 결과 불일치 · 본문 교차 확인 필요");
    }
  }
  let number = [id, original].find(
    (v) => validNumber.test(v.s) && minimumScore(v) >= minimum,
  );
  if (
    !number &&
    !graduate &&
    scan.academicBest &&
    validNumber.test(id.s) &&
    id.s === original.s &&
    Math.min(minimumScore(id), minimumScore(original)) >= 70 &&
    Math.max(minimumScore(id), minimumScore(original)) >= 80 &&
    person.s === name &&
    minimumScore(person) >= minimum
  ) {
    // The two cell reads must agree with both page models in the
    // name/grade block. The sparse page is already counted as original.
    // Send only this exact ID to the existing server-side member check.
    const confirms = (index: number) => {
      const page = pages[index];
      if (!page) return false;
      const start = page.s.indexOf("기본정보");
      const at = page.s.indexOf(id.s);
      if (
        start < 0 ||
        at < start + 4 ||
        at > start + 104 ||
        at !== page.s.lastIndexOf(id.s)
      )
        return false;
      const before = page.s.slice(start + 4, at);
      const after = page.s.slice(at + 10);
      // Preserve the token boundary: the Latin name above the ID can
      // end in OCR digits which compact() would join to the ID.
      return (
        readings[index].text.split(/\s+/u).includes(id.s) &&
        before.includes(name) &&
        !/학과|주민등록번호|계좌번호/u.test(before) &&
        after.startsWith(p.grade) &&
        after
          .slice(p.grade.length)
          .replace(/^[^가-힣\d]{0,3}/u, "")
          .startsWith(status.s)
      );
    };
    const conflicting = readings.some((reading) =>
      reading.text
        .split(/학\s*과\s*[\/／]?\s*전\s*공|주민등록번호|계좌번호/u, 1)[0]
        .split(/\s+/u)
        .some((token) => validNumber.test(token) && token !== id.s),
    );
    if (conflicting)
      return issue("학번 판독 결과 불일치 · 본문 교차 확인 필요");
    if (confirms(3) && (confirms(0) || confirms(1))) number = id;
  }
  return { number };
}
