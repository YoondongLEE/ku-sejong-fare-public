// HEIF 파일의 변환 작업을 화면의 주 실행 흐름과 분리한다.
// libheif 1.23.7 from heic-to 1.6.7, LGPL-3.0, see /heif/LICENSE.txt
// https://github.com/hoppergee/heic-to/tree/v1.6.7
import buildLibheif from "./heif/libheif.js";

// One worker per file. The caller terminates it after transfer to free WASM memory.
self.onmessage = async ({ data: file }) => {
  try {
    const lib = buildLibheif();
    const decoder = new lib.HeifDecoder();
    const images = decoder.decode(await file.arrayBuffer());
    const image = images.find((item) => item.is_primary()) ?? images[0];
    const width = image.get_width();
    const height = image.get_height();
    // Bound the RGBA allocation even if a tiny file declares huge dimensions.
    if (width * height > 52_000_000 || Math.min(width, height) < 1)
      throw Error();
    image.display(new ImageData(width, height), (pixels) => {
      if (!pixels) return self.postMessage(null);
      self.postMessage(pixels, [pixels.data.buffer]);
    });
  } catch {
    self.postMessage(null);
  }
};
