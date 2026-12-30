// 붓글씨 좌표를 보간해 획의 굵기와 진행 속도를 캔버스에 반영한다.
import { lettering } from "./picketStrokes";

type Point = { x: number; y: number; width: number };

// 획의 위치와 굵기를 같은 간격으로 보간한다.
function sample(stroke: number[], size: number, x: number, y: number) {
  const points: Point[] = [];
  const scale = size / 100;
  const end = stroke.length - 3;
  for (let i = 0; i < end; i += 3) {
    const steps = Math.ceil(
      Math.hypot(stroke[i + 3] - stroke[i], stroke[i + 4] - stroke[i + 1]) *
        scale,
    );
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const interpolate = (axis: number) => {
        const a = stroke[Math.max(i - 3, 0) + axis];
        const b = stroke[i + axis];
        const c = stroke[i + 3 + axis];
        const d = stroke[Math.min(i + 6, end) + axis];
        return (
          scale *
          (b +
            t *
              0.5 *
              (c -
                a +
                t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))))
        );
      };
      points.push({
        x: x + interpolate(0),
        y: y + interpolate(1),
        width: Math.max(0, interpolate(2)),
      });
    }
  }
  points.push({
    x: x + stroke[end] * scale,
    y: y + stroke[end + 1] * scale,
    width: stroke[end + 2] * scale,
  });
  return points;
}

// 같은 획을 다시 재생해도 붓털의 질감이 유지되도록 난수의 시작값을 고정한다.
function randomInk() {
  let seed = 1905;
  return () =>
    ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// 획을 순서대로 그리고 재생 중단에 필요한 정리 함수를 제공한다.
export function writePicket(
  canvas: HTMLCanvasElement,
  instant: boolean,
  finish: () => void,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ink = getComputedStyle(canvas);
  const black = ink.getPropertyValue("--ink").trim();
  const crimson = ink.getPropertyValue("--ku").trim();
  const scale = canvas.width / 760;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, 760, 330);
  const random = randomInk();
  let time = 0;
  const paths = lettering.flatMap(
    ({ strokes, size, x, y, crimson: red, newLine }) => {
      time += newLine ? 200 : 36;
      return strokes.map((stroke) => {
        const points = sample(stroke, size, x, y);
        const start = time;
        const duration = 12 + points.length * 0.46;
        time += duration + 5;
        return {
          points,
          start,
          duration,
          color: red ? crimson : black,
          drawn: 0,
        };
      });
    },
  );

  // A slanted nib leaves a broad core and a few separated bristles at the edges.
  const fibres = Array.from({ length: 26 }, (_, i) => ({
    side: (i % 2 ? 1 : -1) * (0.36 + random() * 0.28),
    lag: random() * 2.8,
    weight: 0.18 + random() * 0.65,
  }));
  const dab = ({ x, y, width }: Point, progress: number) => {
    const w = width * (0.95 + random() * 0.1);
    const dry = Math.max(0, progress - 0.62);
    const r = Math.max(0.1, w * (0.46 - dry * 0.42));
    ctx.globalAlpha = 0.77;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.84, -0.84, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.32;
    for (const { side, lag, weight } of fibres) {
      const d = (w + 2.4) * side;
      const h = weight * (w * 0.09 + 0.55);
      ctx.fillRect(x + d * 0.79 + lag - 1.4, y - d * 0.9 + lag * 0.36, h, h);
    }
  };
  const begin = performance.now() - 50;
  let frame = 0;
  let current = 0;
  const draw = (now: number) => {
    const elapsed = now - begin;
    while (current < paths.length) {
      const path = paths[current];
      if (elapsed < path.start) break;
      const fraction = Math.min(1, (elapsed - path.start) / path.duration);
      const count = Math.floor(path.points.length * fraction);
      ctx.fillStyle = path.color;
      while (path.drawn < count) {
        dab(path.points[path.drawn], path.drawn / path.points.length);
        path.drawn++;
      }
      if (fraction < 1) break;
      current++;
    }
    if (current < paths.length) frame = requestAnimationFrame(draw);
    else {
      ctx.globalAlpha = 1;
      finish();
    }
  };
  draw(instant ? Infinity : begin);
  return () => cancelAnimationFrame(frame);
}
