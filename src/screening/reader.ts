// 로컬 한국어 인식 엔진을 준비하고 읽기가 끝나면 호출자가 종료할 수 있게 한다.
import { createWorker, OEM } from "tesseract.js";

// 언어 모델을 같은 출처에서 불러오고 JPEG 데이터만 판독한다.
export async function reader() {
  const base = location.origin + "/ocr/";
  const worker = await createWorker("kor", OEM.LSTM_ONLY, {
    workerPath: base + "worker.min.js",
    workerBlobURL: false,
    corePath: base + "tesseract-core-lstm.wasm.js",
    langPath: base,
    cacheMethod: "none",
    errorHandler: () => {},
  });
  return {
    async read(image: string) {
      if (!image.startsWith("data:image/jpeg;base64,")) throw Error();
      const {
        data: { text, confidence },
      } = await worker.recognize(image);
      return { text, confidence };
    },
    stop: () => worker.terminate(),
  };
}
