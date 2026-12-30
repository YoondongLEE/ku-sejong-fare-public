// 통계 열 정의를 공유해 화면과 내려받는 엑셀의 값과 순서를 맞춘다.
import { strToU8, zipSync } from "fflate";
export const columns = [
  ["authUsers", "Firebase 일반 계정 (미인증 포함)", "개"],
  ["members", "역할 등록 회원", "명"],
  ["students", "재학생 인증", "명"],
  ["alumni", "졸업생 가입", "명"],
  ["applicants", "지원 신청 인원", "명"],
  ["recipients", "실제 지원 인원", "명"],
  ["donors", "실제 후원 인원", "명"],
  ["completed", "지원 완료", "건"],
  ["unmatched", "미매칭 종료", "건"],
  ["unconfirmed", "송금 진행·분쟁 확인 중", "건"],
  ["won", "총 지원금", "원"],
  ["average", "지원받은 1인당 평균", "원"],
] as const;

// 수집되지 않은 통계를 실제 0과 구분한다.
export function missingStat(key: string, final: boolean) {
  return key === "authUsers" && !final ? "조회 실패" : "집계 전";
}

// 집계 열과 값을 엑셀 파일로 묶어 바이트 배열을 반환한다.
export function reportFile(
  data: Record<string, number | null>,
  final: boolean,
) {
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const office =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const relations =
    "http://schemas.openxmlformats.org/package/2006/relationships";
  const kind = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const title = "고대 참석비용지원 · " + (final ? "최종 통계" : "중간 집계");
  const rows: (string | number)[][] = [[title], ["항목", "집계", "단위"]];
  for (const [key, label, unit] of columns) {
    const value = data[key];
    rows.push([
      label,
      typeof value === "number" && Number.isSafeInteger(value)
        ? value
        : missingStat(key, final),
      unit,
    ]);
  }
  rows.push(
    ["인원은 회원 계정별로 한 번만 집계합니다."],
    ["금액과 후원 인원은 후원자 송금 완료 표시 기준입니다."],
  );
  const sheet = rows
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((v, j) => {
            const id = String.fromCharCode(65 + j) + (i + 1);
            return typeof v === "number"
              ? `<c r="${id}" s="${row[2] === "원" ? 1 : 0}"><v>${v}</v></c>`
              : `<c r="${id}" t="inlineStr"><is><t>${v}</t></is></c>`;
          })
          .join("") +
        "</row>",
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${kind}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}styles+xml"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<Relationships xmlns="${relations}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<workbook xmlns="${ns}" xmlns:r="${office}"><sheets><sheet name="운영 통계" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<Relationships xmlns="${relations}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    ),
    // Excel built-in format 3 (#,##0) keeps won amounts numeric.
    "xl/styles.xml": strToU8(
      `<styleSheet xmlns="${ns}">
        <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
        <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
        <borders count="1"><border/></borders>
        <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
        <cellXfs count="2">
          <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
          <xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
        </cellXfs>
        <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
      </styleSheet>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<worksheet xmlns="${ns}"><cols><col min="1" max="1" width="53" customWidth="1"/><col min="2" max="2" width="19" customWidth="1"/></cols><sheetData>${sheet}</sheetData></worksheet>`,
    ),
  });
}
