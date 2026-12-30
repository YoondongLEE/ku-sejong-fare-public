// End-to-end, in memory, no live service or personal documents.
// Set CHECK_OCR=1 with the worker's Tesseract data and Pillow for OCR.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import ts from "typescript";
import { chromium } from "playwright";

function moduleUrl(name) {
  const source = readFileSync(
    new URL("../src/" + name + ".ts", import.meta.url),
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
  return "data:text/javascript;base64," + Buffer.from(js).toString("base64");
}
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const images = await page.evaluate(async (url) => {
    const { encodeUpload } = await import(url);
    const c = document.createElement("canvas");
    c.width = 2200;
    c.height = 3000;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    [
      "졸 업 증 명 서",
      "성       명       홍 길 동",
      "소       속       경영학과",
      "고려대학교",
      "검증용 가상 자료",
    ].forEach((s, i) => {
      ctx.font = (i === 4 ? 30 : 66) + 'px "Apple SD Gothic Neo", sans-serif';
      ctx.fillText(s, 360, 450 + i * 340);
    });
    const capture = async (type = "image/png") =>
      new File(
        [await new Promise((resolve) => c.toBlob(resolve, type, 0.98))],
        "fixture",
        { type },
      );
    const f = await capture();
    const cert = await encodeUpload(f, true);
    const receipt = await encodeUpload(f);
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, 600);
    ctx.fillStyle = "black";
    ctx.font = '66px "Apple SD Gothic Neo", sans-serif';
    const extra = {};
    for (const [key, title] of Object.entries({
      leave: "휴 학 증 명 서",
      completion: "수 료 증 명 서",
      enrollment: "재 학 증 명 서",
    })) {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, 600);
      ctx.fillStyle = "black";
      ctx.fillText(title, 360, 450);
      extra[key] = await encodeUpload(await capture(), true);
    }
    ctx.fillText("학 번 : 2016123456", 360, 2150);
    const student = await encodeUpload(await capture(), true);
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    c.height = 2500;
    c.width = 2500;
    const square = await encodeUpload(await capture(), true);
    c.width = 1125;
    c.height = 1860;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    ctx.font = 'bold 44px "Apple SD Gothic Neo", sans-serif';
    const portal = (degree) => {
      for (const [x, y, line] of [
        [350, 150, "학사행정"],
        [100, 325, "학적    >    학적정보"],
        [50, 480, "기본정보"],
        [520, 640, "홍길동   남"],
        [520, 820, "2016123456"],
        [520, 920, "4학기    재학"],
        [50, 1150, "학과/전공"],
        [65, 1310, "경영학과"],
        [50, 1480, "과정"],
        [65, 1660, degree],
        [50, 1750, "주민등록번호"],
        [65, 1830, "991332-*******"],
      ])
        ctx.fillText(line, x, y);
    };
    portal("학사과정");
    const kupid = await encodeUpload(await capture(), true);
    ctx.fillStyle = "white";
    ctx.fillRect(0, 1520, c.width, 180);
    ctx.fillStyle = "black";
    ctx.fillText("대학원 석·박사통합과정", 65, 1660);
    const graduate = await encodeUpload(await capture(), true);
    c.width = 2500;
    c.height = 2500;
    const im = ctx.createImageData(c.width, c.height);
    let seed = 9;
    for (let i = 0; i < im.data.length; i += 4) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = seed >>> 24;
      im.data[i + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    const noisy = await encodeUpload(await capture("image/jpeg"), true);
    const fieldPhoto = await encodeUpload(await capture("image/jpeg"));
    // Full-colour, high-entropy PNG above the old 12 MB input limit.
    const bytes = new Uint8Array(im.data.buffer);
    for (let i = 0; i < bytes.length; i += 65536)
      crypto.getRandomValues(bytes.subarray(i, i + 65536));
    for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255;
    ctx.putImageData(im, 0, 0);
    const original = await capture();
    const largeReceipt = await encodeUpload(original);
    if (original.size <= 12000000) throw Error("fixture too small");
    c.width = 700;
    c.height = 900;
    const small = await encodeUpload(await capture(), true);
    return {
      kupid,
      graduate,
      cert,
      receipt,
      fieldPhoto,
      largeReceipt,
      noisy,
      small,
      student,
      square,
      ...extra,
    };
  }, moduleUrl("shared/encodeUpload"));
  assert.equal(images.cert.height, 2500);
  assert.equal(images.receipt.height, 1500);
  for (const img of [images.fieldPhoto, images.largeReceipt]) {
    assert(img.width >= 960 && img.width <= 1500);
    assert(img.url.length <= 920000);
  }
  assert.equal(images.small.height, 900);
  assert(images.noisy.height < 2500 && images.noisy.height >= 1200);
  for (const [key, img] of Object.entries(images)) {
    assert.equal(Buffer.from(img.url.split(",")[1], "base64").length, img.size);
    assert(img.size <= 850000);
    const handler = new URL(
      "../supabase/functions/fare/handler.ts",
      import.meta.url,
    ).href;
    const test = spawnSync(
      fileURLToPath(new URL("../node_modules/.bin/deno", import.meta.url)),
      [
        "eval",
        "--no-config",
        "--no-lock",
        "--node-modules-dir=none",
        "import {decode} from " +
          JSON.stringify(handler) +
          "; const data=decode(await new Response(Deno.stdin.readable).text()," +
          !["receipt", "fieldPhoto", "largeReceipt"].includes(key) +
          "); await new Response(data).body.pipeTo(Deno.stdout.writable,{preventClose:true});",
      ],
      { input: img.url, cwd: tmpdir(), maxBuffer: 2000000 },
    );
    assert.equal(test.status, 0, test.stderr.toString().slice(-500));
    assert(test.stdout.length <= 850000);
    console.log(key, img.width, img.height, img.size, "=>", test.stdout.length);
    if (
      process.env.CHECK_OCR === "1" &&
      [
        "kupid",
        "graduate",
        "cert",
        "student",
        "leave",
        "completion",
        "enrollment",
      ].includes(key)
    ) {
      const result = spawnSync(
        "python3",
        [
          "-B",
          "-c",
          "from services.worker.service import read_jpeg; import sys,json; print(json.dumps(read_jpeg(sys.stdin.buffer.read(),True)))",
        ],
        { input: test.stdout },
      );
      assert.equal(result.status, 0, result.stderr.toString());
      const scan = JSON.parse(result.stdout);
      const { screen } = await import("../src/screen.ts");
      const decide = (name) =>
        screen(
          {
            kind: "verify",
            details: {
              role: key === "cert" ? "alumni" : "student",
              name,
              department: "경영학과",
              known: key !== "cert",
              proof: key === "cert" ? undefined : "kupid",
            },
          },
          [scan],
        );
      console.log("synthetic OCR", decide("홍길동"), decide("홍길순"));
      assert(decide("홍길순").issue);
      if (key === "kupid")
        assert.deepEqual(decide("홍길동"), {
          issue: "",
          checkNumber: "2016123456",
        });
      else if (key === "cert") assert.equal(decide("홍길동").issue, "");
      else assert.ok(decide("홍길동").issue);
    }
  }
} finally {
  await browser.close();
}
