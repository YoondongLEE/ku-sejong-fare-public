// 같은 부모를 참조하는 외래 키를 한 묶음으로 그린다. 여러 부모를 가진 테이블은 각 묶음에 다시 나온다.
export function diagram({ tables, constraints, columns }) {
  const fks = constraints.filter((c) => c.kind === "f");
  const pk = (name) =>
    constraints.find((c) => c.tbl === name && c.kind === "p").cols.join(", ");
  const used = new Set(),
    drawn = new Set();
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1776" height="1410" viewBox="0 0 1776 1410" role="img" aria-labelledby="title desc">
<title id="title">학생총회 참석 비용 지원 서비스 ERD</title>
<desc id="desc">부모 테이블의 기본 키에서 자식 테이블의 참조 열로 이어지는 관계도. 실선은 외래 키, 점선은 코드상 연결이다. 자세한 구조는 tables.md를 참고한다.</desc>
<style>text {font-family:Diagram,Pretendard,"Apple SD Gothic Neo","Noto Sans KR",Arial,sans-serif;letter-spacing:-.3px}</style>
<rect width="1776" height="1410" fill="white"/>`,
  ];
  function label(
    x,
    y,
    value,
    size = 21,
    weight = 500,
    end = false,
    invert = false,
  ) {
    const safe = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    svg.push(
      `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${end ? "end" : "start"}" fill="${invert ? "white" : "black"}">${safe}</text>`,
    );
  }
  function line(d, dotted = false, width = 2) {
    svg.push(
      `<path d="${d}" stroke="black" stroke-width="${width}" fill="none"${dotted ? ' stroke-dasharray="6 5"' : ""}/>`,
    );
  }
  function box(x, y, w, h, black = false) {
    svg.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="black" stroke-width="1.5" fill="${black ? "black" : "white"}"/>`,
    );
  }
  label(48, 52, "KU SEJONG   /   DATABASE   /   ENTITY RELATIONSHIPS", 18, 700);
  label(48, 113, "학생총회 참석 비용 지원 서비스", 44, 800);
  label(
    1728,
    52,
    `fare    /    ${tables.length} tables    /    ${columns.length} columns    /    ${fks.length} foreign keys`,
    20,
    650,
    true,
  );
  line("M1000 103h46");
  label(1058, 110, "외래 키", 20);
  line("M1160 103h46", true);
  label(1218, 110, "코드상 연결", 20);
  label(1728, 110, "?  참조 열에 NULL 허용", 20, 500, true);
  line("M48 144H1728", false, 3);
  function group(x, y, parent, entries) {
    drawn.add(parent);
    box(x, y, 540, 60, true);
    label(x + 18, y + 39, parent, 27, 700, false, true);
    label(x + 521, y + 38, "PK   " + pk(parent), 21, 550, true, true);
    let last = y + 60;
    for (const [i, entry] of entries.entries()) {
      const [child, logical] = entry.split(".");
      const row = y + 74 + i * 62;
      const fk = fks.find((c) => c.tbl === child && c.parent === parent);
      if (!logical) {
        if (
          !fk ||
          used.has(fk) ||
          fk.cols.length !== 1 ||
          fk.targets.join(", ") !== pk(parent)
        )
          throw Error(entry);
        used.add(fk);
      }
      drawn.add(child);
      const key = logical || fk.cols[0];
      const col = columns.find((c) => c.tbl === child && c.name === key);
      const unique = constraints.some(
        (c) =>
          c.tbl === child &&
          ["p", "u"].includes(c.kind) &&
          c.cols.length === 1 &&
          c.cols[0] === key,
      );
      line(`M${x + 20} ${last}V${row + 24}H${x + 101}`, !!logical);
      last = row + 24;
      label(
        x + 36,
        row + 16,
        logical ? "연결" : unique ? "0..1" : "0..N",
        17,
        600,
      );
      box(x + 101, row, 439, 48);
      label(x + 116, row + 32, child, 22, 650);
      label(x + 525, row + 32, key + (col.required ? "" : " ?"), 19, 500, true);
    }
  }
  group(48, 182, "profiles", [
    "fare_requests",
    "reservations",
    "verifications",
    "attendance",
    "notifications",
    "request_reports",
    "refund_acceptances",
    "evidence",
    "carpools",
  ]);
  group(618, 182, "fare_requests", [
    "reservations",
    "payout_accounts",
    "dispute_accounts",
    "request_reports",
    "refund_acceptances",
    "taxi_receipts",
    "taxi_shares",
    "seen_images",
    "evidence.req",
  ]);
  group(1188, 182, "reservations", [
    "consents",
    "disputes",
    "account_mail",
    "refund_acceptances",
  ]);
  group(1188, 510, "evidence", [
    "scan_work",
    "vision_consent",
    "deletion_jobs.obj",
    "seen_images.obj",
  ]);
  group(48, 842, "refund_terms", ["refund_acceptances"]);
  group(618, 842, "taxi_groups", ["taxi_shares"]);
  group(1188, 842, "evidence", ["taxi_groups.receipt"]);
  line("M48 1004H1728", false, 3);
  label(48, 1050, "독립 테이블", 27, 750);
  label(
    1728,
    1050,
    "외래 키 없이 설정·집계·운영 기록을 관리하는 테이블",
    20,
    500,
    true,
  );
  const other = [
    ["events", "행사 설정"],
    ["scan_state", "판독기 상태"],
    ["r2_daily", "저장소 일별 사용량"],
    ["final_report", "확정 통계"],
    ["vision_control", "외부 판독 설정"],
    ["r2_limits", "저장소 한도"],
    ["audit_log", "작업·열람 이력"],
    ["vision_counts", "외부 판독 사용량"],
    ["assembly_posts", "총회 이야기"],
  ];
  other.forEach(([name, title], i) => {
    const x = 48 + (i % 3) * 570,
      y = 1080 + Math.floor(i / 3) * 60;
    if (drawn.has(name)) throw Error(name);
    drawn.add(name);
    box(x, y, 540, 48);
    label(x + 16, y + 32, name, 22, 650);
    label(x + 524, y + 32, title, 19, 500, true);
  });
  if (
    used.size !== fks.length ||
    drawn.size !== tables.length ||
    tables.some((t) => !drawn.has(t.name))
  )
    throw Error("ERD 관계와 실제 테이블을 다시 확인하세요.");
  line("M48 1286H1728");
  label(
    48,
    1332,
    "검은 상자는 부모 테이블과 기본 키, 흰 상자는 자식 테이블과 참조 열입니다. 부모가 여러 개인 테이블은 관계마다 반복해 표시합니다.",
    21,
    600,
  );
  label(
    48,
    1372,
    "0..1과 0..N은 부모 한 행에 연결할 수 있는 자식 행 수입니다. 예약 이력은 여러 건이어도 활성 예약은 신청별·후원자별 한 건으로 제한됩니다.",
    20,
  );
  return [...svg, "</svg>", ""].join("\n");
}
