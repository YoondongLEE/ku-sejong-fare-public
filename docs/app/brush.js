// src/home/brush.ts와 picketStrokes.ts를 정적 체험판용으로 묶었다. 다시 만드는 방법은 src/README.md 참고.
"use strict";
var AssemblyBrush = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/home/brush.ts
  var brush_exports = {};
  __export(brush_exports, {
    writePicket: () => writePicket
  });

  // src/home/picketStrokes.ts
  var go = [
    [
      11,
      26,
      1,
      18,
      29,
      13,
      43,
      23,
      11,
      70,
      15,
      12,
      80,
      18,
      18,
      77,
      29,
      12,
      65,
      55,
      8,
      58,
      65,
      1
    ],
    [37, 44, 1, 45, 49, 16, 44, 59, 14, 42, 74, 10, 39, 81, 3],
    [0, 79, 2, 9, 84, 17, 28, 78, 16, 60, 70, 10, 84, 67, 12, 99, 69, 2]
  ];
  var dae = [
    [7, 32, 2, 14, 35, 14, 34, 27, 10, 44, 26, 3],
    [12, 35, 8, 13, 49, 15, 12, 68, 16, 16, 73, 12, 32, 67, 10, 52, 54, 2],
    [57, 12, 2, 61, 21, 16, 56, 47, 14, 50, 76, 10, 46, 90, 1],
    [55, 50, 3, 65, 47, 12, 83, 40, 6],
    [85, 2, 2, 92, 10, 16, 86, 37, 15, 78, 73, 12, 73, 91, 6, 69, 100, 0]
  ];
  var ui = [
    [
      36,
      22,
      1,
      22,
      24,
      8,
      11,
      39,
      14,
      13,
      51,
      11,
      27,
      54,
      10,
      47,
      40,
      9,
      51,
      26,
      12,
      40,
      19,
      11,
      26,
      23,
      1
    ],
    [1, 72, 1, 10, 75, 15, 39, 65, 12, 71, 52, 3, 82, 45, 0],
    [85, 6, 1, 92, 14, 17, 86, 37, 14, 79, 73, 11, 72, 96, 0]
  ];
  var gi = [
    [29, 2, 1, 32, 8, 11, 22, 20, 9, 4, 34, 0],
    [25, 19, 3, 43, 16, 8, 75, 9, 9, 84, 11, 1],
    [28, 29, 2, 37, 29, 7, 62, 24, 7, 74, 24, 1],
    [
      12,
      41,
      1,
      21,
      42,
      10,
      46,
      37,
      7,
      70,
      33,
      8,
      76,
      35,
      11,
      75,
      55,
      10,
      79,
      76,
      11,
      89,
      88,
      13,
      95,
      86,
      8,
      99,
      67,
      0
    ],
    [16, 50, 1, 24, 55, 9, 29, 62, 3],
    [57, 42, 1, 60, 46, 9, 51, 55, 6, 45, 58, 0],
    [7, 68, 1, 13, 69, 9, 38, 64, 7, 58, 60, 7, 66, 61, 1],
    [38, 42, 2, 41, 48, 11, 38, 71, 10, 34, 93, 5, 31, 99, 0],
    [37, 65, 6, 20, 82, 9, 2, 92, 0],
    [39, 68, 1, 51, 73, 7, 61, 82, 9, 63, 86, 1]
  ];
  var gae = [
    [1, 38, 1, 6, 40, 8, 26, 32, 8, 34, 32, 1],
    [21, 6, 1, 24, 11, 11, 20, 38, 10, 15, 74, 8, 11, 94, 1],
    [18, 40, 5, 10, 57, 8, -3, 72, 0],
    [20, 42, 1, 28, 50, 8, 29, 56, 2],
    [49, 1, 2, 52, 5, 9, 42, 18, 1],
    [36, 20, 1, 38, 27, 8, 36, 51, 5],
    [36, 23, 3, 55, 16, 7, 61, 19, 9, 55, 45, 6],
    [37, 34, 3, 53, 30, 6, 56, 30, 1],
    [35, 48, 3, 52, 43, 7, 57, 44, 2],
    [54, 50, 1, 56, 55, 8, 37, 65, 1],
    [38, 49, 5, 34, 68, 9, 34, 78, 10, 54, 68, 1],
    [65, 19, 1, 71, 20, 8, 88, 15, 7, 97, 15, 1],
    [70, 27, 1, 64, 48, 9, 82, 43, 7, 100, 41, 1],
    [83, 19, 4, 77, 48, 9, 66, 72, 9, 48, 89, 6, 36, 94, 0],
    [79, 48, 2, 78, 60, 9, 76, 82, 10, 82, 88, 10, 95, 85, 11, 99, 67, 0]
  ];
  var wa = [
    [
      32,
      23,
      0,
      17,
      26,
      10,
      10,
      42,
      14,
      15,
      53,
      10,
      30,
      52,
      9,
      45,
      39,
      10,
      46,
      25,
      13,
      34,
      19,
      10,
      22,
      24,
      0
    ],
    [27, 54, 7, 28, 63, 13, 26, 74, 7],
    [-2, 78, 1, 6, 81, 14, 30, 73, 11, 52, 64, 6, 68, 54, 0],
    [72, 3, 1, 79, 12, 17, 72, 36, 15, 66, 70, 12, 60, 93, 1],
    [70, 47, 5, 85, 41, 12, 99, 38, 8, 119, 28, 0]
  ];
  var se = [
    [33, 19, 1, 36, 27, 16, 21, 52, 16, 5, 71, 9, -7, 79, 0],
    [27, 43, 2, 31, 57, 10, 40, 69, 14, 44, 73, 1],
    [40, 46, 2, 46, 46, 11, 62, 40, 7],
    [62, 12, 1, 68, 19, 14, 62, 49, 13, 54, 83, 1],
    [87, 4, 2, 94, 13, 16, 88, 38, 14, 80, 76, 11, 73, 98, 0]
  ];
  var jong = [
    [14, 12, 1, 22, 16, 11, 52, 10, 9, 76, 6, 10, 84, 9, 0],
    [50, 11, 5, 46, 20, 14, 31, 32, 11, 6, 42, 0],
    [46, 20, 2, 59, 25, 10, 77, 31, 14, 87, 31, 0],
    [42, 33, 1, 48, 39, 14, 45, 52, 9],
    [1, 53, 1, 10, 56, 13, 43, 51, 11, 74, 46, 9, 92, 48, 1],
    [
      46,
      65,
      0,
      29,
      69,
      9,
      22,
      82,
      14,
      30,
      94,
      12,
      49,
      92,
      9,
      64,
      80,
      10,
      64,
      69,
      13,
      50,
      64,
      10,
      39,
      68,
      1
    ]
  ];
  var ji = [
    [21, 1, 1, 24, 6, 10, 15, 19, 8, 5, 25, 0],
    [18, 16, 3, 28, 15, 8, 46, 11, 7, 52, 12, 1],
    [0, 34, 1, 8, 35, 9, 36, 29, 7, 50, 27, 1],
    [31, 14, 3, 31, 25, 10, 23, 42, 10, 10, 53, 6, 0, 56, 0],
    [27, 34, 2, 38, 39, 9, 45, 47, 4],
    [55, 13, 1, 58, 19, 10, 56, 42, 8, 55, 48, 1],
    [58, 17, 3, 84, 10, 8, 92, 14, 12, 85, 38, 6],
    [55, 43, 4, 78, 38, 9, 89, 39, 2],
    [22, 58, 1, 26, 66, 11, 23, 94, 9, 22, 100, 0],
    [24, 60, 4, 57, 54, 8, 75, 53, 11, 78, 58, 11, 72, 87, 11, 68, 95, 2],
    [25, 75, 2, 42, 72, 7, 65, 69, 1],
    [23, 91, 6, 48, 87, 9, 71, 86, 7]
  ];
  var hye = [
    [8, 12, 2, 17, 13, 8, 43, 9, 5],
    [12, 23, 2, 39, 19, 6],
    [2, 36, 1, 20, 33, 8, 45, 29, 3],
    [26, 1, 1, 30, 7, 10, 27, 35, 7, 25, 41, 0],
    [52, 12, 2, 64, 11, 8, 89, 6, 8, 95, 7, 0],
    [53, 21, 2, 82, 17, 7, 88, 17, 1],
    [47, 32, 1, 58, 31, 7, 89, 26, 8, 97, 28, 1],
    [68, -4, 1, 73, 2, 10, 69, 27, 8, 65, 37, 0],
    [17, 45, 1, 25, 46, 8, 68, 38, 7, 78, 40, 11, 72, 64, 7],
    [4, 58, 1, 13, 59, 10, 53, 53, 7, 85, 49, 7, 95, 50, 1],
    [18, 70, 1, 32, 69, 8, 65, 63, 7, 76, 65, 2],
    [15, 76, 1, 12, 88, 12, 3, 95, 2],
    [28, 75, 1, 31, 81, 11, 34, 90, 10, 56, 92, 11, 71, 88, 12, 76, 74, 1],
    [45, 70, 1, 54, 75, 9, 57, 82, 2],
    [81, 68, 0, 92, 75, 10, 98, 86, 4]
  ];
  var ro = [
    [15, 19, 1, 23, 22, 13, 58, 13, 11, 75, 13, 15, 66, 35, 9],
    [19, 41, 5, 55, 34, 10, 75, 34, 3],
    [19, 38, 1, 21, 46, 14, 18, 61, 14, 41, 55, 10, 76, 49, 7, 85, 51, 0],
    [43, 53, 6, 46, 62, 14, 43, 77, 10],
    [-6, 83, 1, 6, 87, 17, 34, 79, 15, 76, 70, 11, 98, 68, 5, 126, 61, 0]
  ];
  var lettering = [
    { strokes: go, x: 15, y: 44, size: 115 },
    { strokes: dae, x: 134, y: 22, size: 116 },
    { strokes: ui, x: 239, y: 45, size: 82 },
    { strokes: gi, x: 334, y: 15, size: 131, crimson: true },
    { strokes: gae, x: 478, y: 10, size: 130, crimson: true },
    { strokes: wa, x: 621, y: 32, size: 91 },
    { strokes: se, x: 44, y: 199, size: 115, newLine: true },
    { strokes: jong, x: 151, y: 184, size: 115 },
    { strokes: ui, x: 263, y: 206, size: 79 },
    { strokes: ji, x: 353, y: 173, size: 131, crimson: true },
    { strokes: hye, x: 492, y: 173, size: 126, crimson: true },
    { strokes: ro, x: 637, y: 179, size: 93 }
  ];

  // src/home/brush.ts
  function sample(stroke, size, x, y) {
    const points = [];
    const scale = size / 100;
    const end = stroke.length - 3;
    for (let i = 0; i < end; i += 3) {
      const steps = Math.ceil(
        Math.hypot(stroke[i + 3] - stroke[i], stroke[i + 4] - stroke[i + 1]) * scale
      );
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        const interpolate = (axis) => {
          const a = stroke[Math.max(i - 3, 0) + axis];
          const b = stroke[i + axis];
          const c = stroke[i + 3 + axis];
          const d = stroke[Math.min(i + 6, end) + axis];
          return scale * (b + t * 0.5 * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))));
        };
        points.push({
          x: x + interpolate(0),
          y: y + interpolate(1),
          width: Math.max(0, interpolate(2))
        });
      }
    }
    points.push({
      x: x + stroke[end] * scale,
      y: y + stroke[end + 1] * scale,
      width: stroke[end + 2] * scale
    });
    return points;
  }
  function randomInk() {
    let seed = 1905;
    return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function writePicket(canvas, instant, finish) {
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
            drawn: 0
          };
        });
      }
    );
    const fibres = Array.from({ length: 26 }, (_, i) => ({
      side: (i % 2 ? 1 : -1) * (0.36 + random() * 0.28),
      lag: random() * 2.8,
      weight: 0.18 + random() * 0.65
    }));
    const dab = ({ x, y, width }, progress) => {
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
    const draw = (now) => {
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
  return __toCommonJS(brush_exports);
})();
