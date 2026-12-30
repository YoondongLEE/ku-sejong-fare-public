// 로컬 판독기 이미지와 소스를 대조한 뒤 지정한 입력으로 판독 결과를 확인한다.
// Run from the project root with Node 22 --experimental-strip-types.
// Read cases on stdin. Never copy an applicant's image into a Docker build.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
import { chromium } from "playwright";
import ts from "typescript";
import { certificateJpeg } from "../../supabase/functions/fare/certificate.ts";
import { screen } from "../../src/screen.ts";

const cases = JSON.parse(readFileSync(0, "utf8"));
if (!Array.isArray(cases) || !cases.length) throw Error("No test cases");
const image = process.argv[2] || "ku-fare-ocr:check";
const source = ts.transpile(readFileSync("src/shared/encodeUpload.ts", "utf8"), {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
});

// 격리된 판독기 컨테이너에서 확인용 입력만 처리한다.
function run(args, input) {
  const r = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "-i",
      "--network=none",
      "--read-only",
      "--platform=linux/amd64",
      "--entrypoint=python3",
      image,
      "-B",
      "-c",
      args,
    ],
    { input, timeout: 90000 },
  );
  if (r.status !== 0) throw Error("Local OCR container failed");
  return r.stdout;
}
// 판독 로직 전체가 현재 소스와 같은 이미지에서만 결과를 비교한다.
for (const file of [
  "service.py",
  ...readdirSync("services/worker/recognition")
    .filter((name) => name.endsWith(".py"))
    .map((name) => "recognition/" + name),
]) {
  const installed = run(
    "import sys;sys.stdout.buffer.write(open(" +
      JSON.stringify("/srv/" + file) +
      ",'rb').read())",
    "",
  );
  if (!installed.equals(readFileSync("services/worker/" + file)))
    throw Error("Rebuild the OCR image");
}
// A copied admin preview is often a PNG of an already decoded JPEG.
// Recompressing it can change segmentation. Test those pixels separately
// from the normal upload. Never change the production JPEG-only entry point.
const readPixels = `
import sys,json,io
from unittest.mock import patch
sys.path.insert(0,'/srv')
from PIL import Image
from recognition.certificates import read_certificate
data=sys.stdin.buffer.read()
with Image.open(io.BytesIO(data), formats=['PNG']) as im:
    if im.width >= im.height or im.width*im.height > 8000000:
        raise ValueError("Expected a mobile screenshot")
    im.load()
with patch.object(Image, 'open', return_value=im):
    print(json.dumps(read_certificate(data)))
`;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ offline: true });
  const moduleUrl =
    "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  for (const [i, item] of cases.entries()) {
    const { file, name, number, department, stored } = item;
    const type = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
    }[extname(file).toLowerCase()];
    const raw = readFileSync(file);
    const modes = stored ? [null] : [...(item.qualities ?? [null])];
    if (item.previewPixels) {
      if (stored || type !== "image/png") throw Error("Expected a PNG preview");
      modes.unshift("pixels");
    }
    if (!modes.length) throw Error("No checks requested");
    for (const quality of modes) {
      const pixels = quality === "pixels";
      if (
        !pixels &&
        quality !== null &&
        ![0.95, 0.92, 0.89, 0.85].includes(quality)
      )
        throw Error("Invalid quality");
      const bytes =
        stored || pixels
          ? raw
          : Buffer.from(
              await page.evaluate(
                async ({ moduleUrl, type, data, quality }) => {
                  const { encodeUpload } = await import(moduleUrl);
                  const blob = new File(
                    [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
                    "test",
                    { type },
                  );
                  // Exercise each existing compression level without changing app code.
                  const canvas = HTMLCanvasElement.prototype;
                  const original = canvas.toBlob;
                  try {
                    if (quality)
                      canvas.toBlob = function (cb, mime) {
                        return original.call(this, cb, mime, quality);
                      };
                    return (await encodeUpload(blob, true)).url.split(",")[1];
                  } finally {
                    canvas.toBlob = original;
                  }
                },
                { moduleUrl, type, data: raw.toString("base64"), quality },
              ),
              "base64",
            );
      const scan = JSON.parse(
        run(
          pixels
            ? readPixels
            : "import sys,json;sys.path.insert(0,'/srv');from service import read_jpeg;print(json.dumps(read_jpeg(sys.stdin.buffer.read(),True)))",
          stored || pixels ? bytes : certificateJpeg(bytes),
        ),
      );
      const details = {
        role: "student",
        proof: "kupid",
        known: true,
        name,
        department,
      };
      const decide = (changes = {}) =>
        screen({ kind: "verify", details, ...changes }, [scan]);
      const verdict = decide();
      const match = !verdict.issue && verdict.checkNumber === number;
      const blocked = [
        { duplicate: true },
        { details: { ...details, conflict: true } },
        { details: { ...details, name: name + "가" } },
        { details: { ...details, department: "검증용가상학과" } },
      ].every((change) => !!decide(change).issue);
      console.log(
        i + 1,
        stored ? "stored" : (quality ?? "upload"),
        verdict.issue || (match ? "matched" : "ID mismatch"),
        blocked ? "controls OK" : "control failed",
      );
      if (match !== (item.expectMatch ?? true) || !blocked)
        process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
