import { createWorker, OEM } from "tesseract.js";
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
