// 브라우저에서 사진을 읽고 크기와 형식을 업로드 규격에 맞춘다.
export const maxImageMB = 50;
export const imageFormats = "JPG, PNG, WebP, HEIC, HEIF";

// 브라우저가 직접 열지 못하는 사진을 변환한다.
async function decodeHeif(file: File) {
  // Prefer the OS decoder, especially for high-resolution iPhone photos.
  try {
    return await createImageBitmap(file);
  } catch {
    const worker = new Worker("/heif-worker.js", { type: "module" });
    let timeout: number | undefined;
    try {
      const pixels = await new Promise<ImageData>((resolve, reject) => {
        timeout = window.setTimeout(reject, 45000);
        worker.onmessage = ({ data }) =>
          data instanceof ImageData ? resolve(data) : reject();
        worker.onerror = worker.onmessageerror = () => reject();
        worker.postMessage(file);
      });
      return await createImageBitmap(pixels);
    } finally {
      window.clearTimeout(timeout);
      worker.terminate();
    }
  }
}

// Avoid holding several full-resolution HEIF bitmaps in memory on mobile.
let heifQueue = Promise.resolve();

// 파일 종류와 크기를 확인하고 증빙 용도에 맞는 JPEG를 만든다.
export async function encodeUpload(file: File, certificate = false) {
  if (file.size > maxImageMB * 1_000_000) throw Error("sourceSize");
  // Pickers may omit the MIME type or return a converted JPEG with a HEIC name.
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const brand = String.fromCharCode(...header.slice(4));
  if (/^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) {
    const result = heifQueue.then(async () => {
      const bitmap = await decodeHeif(file).catch(() => {
        throw Error("heif");
      });
      return compress(bitmap, certificate);
    });
    heifQueue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
    !(header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)
  )
    throw Error(/\.hei[cf]$/i.test(file.name) ? "heif" : "file");
  return compress(await createImageBitmap(file), certificate);
}

// 해상도와 압축률을 조절해 업로드 크기에 맞춘다.
async function compress(img: ImageBitmap, certificate: boolean) {
  const c = document.createElement("canvas");
  try {
    // Preserve the profile's resolution on long KUPID scrolling captures.
    // Never crop receipts or attendance photos.
    const cropped = certificate && img.height > img.width * 3;
    const height = cropped ? img.width * 2 : img.height;
    const longest = Math.max(img.width, height);
    let edge = Math.min(longest, certificate ? 2500 : 1500);
    const floor = Math.min(edge, certificate ? 1200 : 960);
    const qualities = certificate
      ? [0.95, 0.92, 0.89, 0.85]
      : [0.8, 0.74, 0.68];
    const ctx = c.getContext("2d")!;
    for (;;) {
      c.width = Math.round((img.width * edge) / longest);
      c.height = Math.round((height * edge) / longest);
      if (Math.min(c.width, c.height) < 100) throw Error("small");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, img.width, height, 0, 0, c.width, c.height);
      // Every attempt starts from the original bitmap, never from a prior JPEG.
      for (const q of qualities) {
        const jpeg = await new Promise<Blob | null>((resolve) =>
          c.toBlob(resolve, "image/jpeg", q),
        );
        if (jpeg?.type !== "image/jpeg") throw Error("file");
        // Leave headroom for server JPEG re-encoding and four base64 files
        // in the same request. Keep the existing OCR quality for certificates.
        if (jpeg.size > (certificate ? 850000 : 580000)) continue;
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(jpeg);
        });
        return {
          url,
          width: c.width,
          height: c.height,
          size: jpeg.size,
          cropped,
        };
      }
      if (edge === floor) throw Error("large");
      edge = Math.max(floor, Math.floor(edge * 0.85));
    }
  } finally {
    img.close();
    c.width = c.height = 0;
  }
}
