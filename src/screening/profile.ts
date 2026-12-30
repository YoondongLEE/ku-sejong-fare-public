// KUPID 학적 화면에서 이름·학번·학적 상태와 과정이 속한 행을 구별한다.
import {
  compact,
  type Reading,
  type Scan,
  agreedNameMinimum,
  scoredText,
} from "./readings.ts";

// 한 판독 결과에 등장하는 학번 후보를 추린다.
export function studentNumbers(pass: Reading) {
  return pass.text
    .split(/\r?\n/u)
    .flatMap((row) => compact(row).match(/(?<!\d)(?:19|20)\d{8}(?!\d)/g) ?? []);
}

// OCR can insert a divider between the profile name and the gender column.
// Keep any attached syllable, including a real name ending in 남 or 여.
export function profileRowName(row: string) {
  return compact(row.trim().replace(/\s+_?\s*[남여]$/u, ""));
}

// Sparse page segmentation can drop final consonants. This is a check
// on the noisy row only, never a source of an applicant's name.

// 한글 받침이 빠진 판독인지 글자 단위로 판별한다.
export function lostFinals(row: string, name: string) {
  return (
    /^[가-힣]{3,6}$/u.test(name) &&
    row !== name &&
    row.length === name.length &&
    [...name].every(
      (syllable, i) =>
        row[i] === syllable ||
        row[i] ===
          syllable
            .normalize("NFD")
            .replace(/[\u11a8-\u11c2]$/u, "")
            .normalize("NFC"),
    )
  );
}

// For a weaker grade-layout name, require a second model to read the same
// complete name in the first profile row and the same student number below.

// 전체 화면과 개별 이름 영역의 결과가 서로 뒷받침되는지 확인한다.
export function confirmsProfileName(
  pass: Reading,
  name: string,
  number: string,
  heading = /기\s*본\s*정\s*보/u,
) {
  const parsed = scoredText(pass);
  if (!parsed || !/^[가-힣]{2,6}$/u.test(name)) return false;
  const parts = pass.text.normalize("NFC").split(heading);
  if (parts.length !== 2) return false;
  const [row, ...rest] = parts[1].trim().split(/\r?\n/u);
  const full = compact(row);
  if (
    full !== name &&
    compact(row.replace(/\s+(?:[^\p{L}\p{N}\s]\s*)?[남여]\s*$/u, "")) !== name
  )
    return false;
  // A stray glyph from the adjacent profile photo can share the ID row.
  const ids = rest
    .slice(0, 4)
    .flatMap(
      (line) => compact(line).match(/(?<!\d)(?:19|20)\d{8}(?!\d)/g) ?? [],
    );
  if (ids.length !== 1 || ids[0] !== number) return false;
  const start = compact(parts[0]).length + 4;
  const scores = parsed.scores.slice(start, start + name.length);
  return (
    scores.reduce((sum, v) => sum + v, 0) / name.length >= agreedNameMinimum
  );
}

// Restrict exclusions to the current badge. History fields never establish graduation.

// 졸업 이력과 현재 상태를 구분해 학년 옆에 졸업 판정과 충돌하는 표기가 있는지 확인한다.
export function conflictingGraduateStatus(text: string) {
  return /\d학[년기][:：]?(?:재학|휴학|수료|초과학기|학사학위취득유예|졸업(?:유예|예정|일자|일시|연도|년도|학기|취소|불가|요건|신청)|미졸업|제적|자퇴|미재학)/u.test(
    text,
  );
}

// Score the two fields separately within one KUPID block. A separator
// inside a major must not hide the degree, or vice versa.

// 과정 표기를 학적 상태와 별도로 확인한다.
export function programFields(text: string) {
  const label = text.match(/학과[\/／]?전공[:：]?/u);
  if (!label) return {};
  const start = label.index! + label[0].length;
  const block = text
    .slice(start, start + 110)
    .split(
      /주민등록번호|지도교수|은행명|계좌번호|졸업일자|졸업[년연]|입학사항|학과[\/／]?전공/u,
      1,
    )[0];
  const boundary = block.match(/과정[:：]?/u);
  // A cropped KUPID screen can end at the major or the 과정 label.
  // Never treat an unrecognised course value as an empty field.
  if (!boundary) {
    if (block.length > 80 || !/(학과|학부|전공|[)）])$/u.test(block)) return {};
    return { major: { value: block, start }, clipped: true };
  }
  if (boundary.index! > 80) return {};
  const offset = boundary.index! + boundary[0].length;
  const degree = block
    .slice(offset)
    .match(/^(학부학사과정|학사과정|학부과정|학부)(?=$|[^가-힣])/u);
  return {
    major: { value: block.slice(0, boundary.index), start },
    clipped: start + offset === text.length,
    degree: degree && { value: degree[1], start: start + offset },
  };
}

// A crop can shave off the first consonant, while the full page fuses
// the last syllable with the gender marker. Only use that suffix when
// sparse OCR actually shows it on a separate line below the full name.

// 학번 주변에 따로 떨어진 이름 행을 대조한다.
export function separatedProfileName(scan: Scan, number: string) {
  if (!scan.academicBest || scan.variants?.length !== 2) return;

  // 같은 학번이 있는 기본 정보 영역만 행 단위로 나눈다.
  function rows(pass: Reading) {
    const parts = pass.text.normalize("NFC").split(/기\s*본\s*정\s*보/u);
    if (parts.length !== 2 || studentNumbers(pass).join() !== number) return;
    const lines = parts[1].trim().split(/\r?\n/u).map(compact);
    const at = lines.findIndex((line) => line.includes(number));
    if (at < 1 || at > 5) return;
    return lines;
  }
  const sparse = rows(scan.variants[1]);
  if (
    !sparse ||
    !/^[가-힣]{3,6}$/u.test(sparse[0]) ||
    !/^[남여]$/u.test(sparse[1])
  )
    return;
  const [printed, marker] = sparse;
  if (
    ![scan.variants[0], scan.academicBest].every(
      (pass) =>
        rows(pass)?.[0].replace(/^[^\p{L}\p{N}]/u, "") === printed + marker,
    )
  )
    return;
  return printed;
}
