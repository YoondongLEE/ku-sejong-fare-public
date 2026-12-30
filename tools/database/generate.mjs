// 로컬 마이그레이션으로 명세와 관계도를 다시 만든다. --check는 파일을 쓰지 않는다.
import { readFileSync, writeFileSync } from "node:fs";
import { deepStrictEqual } from "node:assert";
import { readCatalog } from "./catalog.mjs";
import { domains } from "./descriptions.mjs";
import { diagram } from "./diagram.mjs";

const folder = new URL("../../docs/database/", import.meta.url);
const flags = process.argv.slice(2);
if (flags.some((f) => !["--check", "--png"].includes(f)) || flags.length > 1)
  throw Error("node tools/database/generate.mjs [--check | --png]");
const db = await readCatalog();
const { files, tables, views, columns, constraints, indexes, triggers, api } =
  db;
const descriptions = Object.values(domains).flatMap((group) =>
  Object.keys(group),
);
deepStrictEqual(
  descriptions.sort(),
  tables.map((t) => t.name).sort(),
  "테이블 설명을 확인하세요.",
);
const foreign = constraints.filter((c) => c.kind === "f");
const code = (s) => "`" + s.replaceAll("|", "\\|") + "`";
const yn = (v) => (v ? "허용" : "차단");
const counts = `테이블 ${tables.length}개 · 뷰 ${views.length}개 · 열 ${columns.length}개 · 외래 키 ${foreign.length}개`;
const md = [
  "# fare 스키마 명세서",
  "",
  "![회원, 신청, 신고, 증빙, 판독, 게시물과 운영 통계로 분류한 32개 테이블](../overview/catalog.png)",
  "",
  "[구조와 생명주기](../DATABASE.md) · [관계도](erd.svg) · [생성 코드](../../tools/database/generate.mjs)",
  "",
  `[마이그레이션](../../supabase/migrations) ${files.length}개를 ${code(files.at(-1))}까지 빈 PGlite에 적용했다. ${counts}를 확인했다.`,
  "",
  "각 표의 NULL은 DB가 NULL을 허용하는지 나타낸다. 기본값의 — 표시는 명시적인 기본값이 없다는 뜻이다. PK·UNIQUE 제약으로 자동 생성된 인덱스는 제약에만 표시했다. 업무상 추가 조건은 API 함수와 [생명주기](../DATABASE.md)에서 확인한다.",
  "",
  "| 영역 | 테이블 |",
  "| --- | --- |",
];
for (const [section, group] of Object.entries(domains)) {
  md.push(
    `| ${section} | ${Object.keys(group)
      .map((t) => "[" + t + "](#" + t + ")")
      .join(" · ")} |`,
  );
}
md.push(
  "",
  "## 접근 경계",
  "",
  "아래 결과는 로컬 역할에 부여된 권한을 기준으로 한다. 스키마 USAGE와 테이블의 SELECT·INSERT·UPDATE·DELETE 중 하나 이상을 함께 가진 역할을 ‘직접 권한’에 표시한다. 행 수준 보안(RLS) 활성화 여부는 따로 표시한다. 운영 환경의 추가 권한은 포함하지 않는다.",
  "",
  "| public 함수 | SECURITY DEFINER | anon | authenticated | service_role |",
  "| --- | --- | --- | --- | --- |",
);
for (const a of api)
  md.push(
    `| ${code(a.name)} | ${a.definer ? "예" : "아니요"} | ${yn(a.anon)} | ${yn(a.authenticated)} | ${yn(a.service)} |`,
  );
md.push("", "## 조회용 뷰", "");
for (const v of views)
  md.push("### " + v.name, "", "```sql", v.definition.trim(), "```", "");
for (const [section, group] of Object.entries(domains)) {
  md.push("## " + section, "");
  for (const [name, [purpose, fields]] of Object.entries(group)) {
    const table = tables.find((t) => t.name === name);
    const rows = columns.filter((c) => c.tbl === name);
    deepStrictEqual(
      Object.keys(fields).sort(),
      rows.map((c) => c.name).sort(),
      name + " 열 설명을 확인하세요.",
    );
    md.push(
      "### " + name,
      "",
      `${purpose} · RLS ${table.rls ? "사용" : "미사용"} · 직접 권한 ${table.direct.join(", ") || "없음"}`,
      "",
      "| 열 | 자료형 | NULL | 기본값 | 의미 |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const c of rows) {
      const initial = c.identity
        ? c.identity === "a"
          ? "IDENTITY ALWAYS"
          : "IDENTITY BY DEFAULT"
        : c.initial;
      md.push(
        `| ${code(c.name)} | ${code(c.type)} | ${c.required ? "불가" : "허용"} | ${initial === null ? "—" : code(initial)} | ${fields[c.name]} |`,
      );
    }
    md.push("");
    for (const c of [...constraints, ...indexes, ...triggers].filter(
      (c) => c.tbl === name,
    ))
      md.push("- " + code(c.name) + " · " + code(c.definition));
    md.push("", "[목차로 돌아가기](#fare-스키마-명세서)", "");
  }
}
const svg = diagram(db);
const output = { "tables.md": md.join("\n"), "erd.svg": svg };
for (const [name, data] of Object.entries(output)) {
  const file = new URL(name, folder);
  if (flags.includes("--check")) {
    if (readFileSync(file, "utf8") !== data) throw Error(name + " 갱신 필요");
  } else writeFileSync(file, data);
}
console.log(
  counts,
  `· 제약 ${constraints.length}개 · 별도 인덱스 ${indexes.length}개 · 트리거 ${triggers.length}개`,
);

// PNG 내보내기만 브라우저를 사용한다. 폰트와 SVG는 로컬에서 가져온다.
if (flags.includes("--png")) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      deviceScaleFactor: 2,
      viewport: { width: 1776, height: 1410 },
      offline: true,
    });
    const font = readFileSync(
      new URL(
        "../../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
        import.meta.url,
      ),
      "base64",
    );
    await page.setContent(
      `<style>body{margin:0}@font-face{font-family:Diagram;src:url(data:font/woff2;base64,${font});font-weight:100 900}</style>${svg}`,
    );
    await page.evaluate(async () => {
      await document.fonts.ready;
      if (!document.fonts.check("20px Diagram")) throw Error("글꼴 로딩 실패");
      const rects = Array.from(document.querySelectorAll("text"), (t) =>
        t.getBBox(),
      );
      for (const r of rects) {
        if (
          r.x < 0 ||
          r.y < 0 ||
          r.x + r.width > 1776 ||
          r.y + r.height > 1410 ||
          rects.some(
            (q) =>
              q !== r &&
              q.x < r.x + r.width &&
              r.x < q.x + q.width &&
              q.y < r.y + r.height &&
              r.y < q.y + q.height,
          )
        )
          throw Error("ERD 글자 배치를 확인하세요.");
      }
    });
    const png = await page.locator("svg").screenshot();
    writeFileSync(new URL("erd.png", folder), png);
  } finally {
    await browser.close();
  }
}
