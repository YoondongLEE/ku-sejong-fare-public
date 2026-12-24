export async function encodeUpload(file: File, certificate = false) {
  if (
    file.size > 12000000 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw Error("file");
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas");
  try {
    const longest = Math.max(img.width, img.height);
    let edge = Math.min(longest, certificate ? 2500 : 1500);
    const floor = Math.min(edge, 1200);
    const ctx = c.getContext("2d")!;
    for (;;) {
      c.width = Math.round((img.width * edge) / longest);
      c.height = Math.round((img.height * edge) / longest);
      if (Math.min(c.width, c.height) < 100) throw Error("small");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      if (certificate) ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      // Every attempt starts from the original bitmap, never from a prior JPEG.
      for (const q of certificate ? [0.95, 0.92, 0.89, 0.85] : [0.8]) {
        const jpeg = await new Promise<Blob | null>((resolve) =>
          c.toBlob(resolve, "image/jpeg", q),
        );
        if (jpeg?.type !== "image/jpeg") throw Error("file");
        if (
          certificate
            ? jpeg.size > 850000
            : 23 + Math.ceil(jpeg.size / 3) * 4 > 920000
        )
          continue;
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(jpeg);
        });
        return { url, width: c.width, height: c.height, size: jpeg.size };
      }
      if (!certificate || edge === floor) throw Error("large");
      edge = Math.max(floor, Math.floor(edge * 0.85));
    }
  } finally {
    img.close();
    c.width = c.height = 0;
  }
}
