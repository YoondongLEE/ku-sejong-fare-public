// 학적 증빙의 JPEG 구조와 크기를 검사한다.
// Keep the compressed pixels from canvas. Accept a single baseline scan and
// copy only JPEG coding segments, never EXIF, thumbnails, comments or trailers.

// 판독기로 보낼 수 있는 JPEG 형식과 크기인지 확인한다.
export function certificateJpeg(input: Uint8Array) {
  if (input.length > 850000 || input[0] !== 255 || input[1] !== 216)
    throw Error();
  const out = new Uint8Array(input.length);
  out.set(input.subarray(0, 2));
  let i = 2,
    written = 2,
    components = 0;
  for (let count = 0; count < 128 && i < input.length; count++) {
    const start = i;
    if (input[i++] !== 255) throw Error();
    const marker = input[i++];
    const size = input[i] * 256 + input[i + 1];
    const end = i + size;
    if (!(size >= 2 && end <= input.length)) throw Error();
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      i = end;
      continue;
    }
    if (marker === 0xc0) {
      if (components || input[i + 2] !== 8) throw Error();
      const h = input[i + 3] * 256 + input[i + 4],
        w = input[i + 5] * 256 + input[i + 6];
      components = input[i + 7];
      if (
        Math.min(w, h) < 100 ||
        Math.max(w, h) > 2500 ||
        ![1, 3].includes(components) ||
        size !== 8 + 3 * components
      )
        throw Error();
      for (let n = 0; n < components; n++) {
        if (![0x11, 0x21, 0x12, 0x22].includes(input[i + 9 + n * 3]))
          throw Error();
      }
    } else if (marker === 0xda) {
      if (
        !components ||
        input[i + 2] !== components ||
        size !== 6 + 2 * components ||
        input[end - 3] !== 0 ||
        input[end - 2] !== 63 ||
        input[end - 1] !== 0
      )
        throw Error();
      // The only escapes inside a baseline scan are stuffed FF and restarts.
      for (let j = end; j < input.length; j++) {
        if (input[j] !== 255) continue;
        const code = input[++j];
        if (code === 0 || (code >= 0xd0 && code <= 0xd7)) continue;
        if (code !== 0xd9 || j === end + 1) throw Error();
        out.set(input.subarray(start, j + 1), written);
        return out.slice(0, written + j + 1 - start);
      }
      throw Error();
    } else if (
      ![0xdb, 0xc4, 0xdd].includes(marker) ||
      (marker === 0xdd && size !== 4)
    )
      throw Error();
    out.set(input.subarray(start, end), written);
    written += end - start;
    i = end;
  }
  throw Error();
}
