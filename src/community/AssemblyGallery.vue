<!-- 총회 포스터와 붓글씨 재생을 관리하며 사용자의 동작 줄이기 설정을 따른다. -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watchEffect } from "vue";
import {
  ArrowLeft,
  ArrowRight,
  Images,
  Pause,
  Play,
  RotateCcw,
  X,
} from "lucide-vue-next";
import { writePicket } from "../home/brush";

const hasPrints = import.meta.env.HAS_PRINTS;
const prints = [
  {
    title: "포스터",
    src: "/sejong-assembly.jpg",
    width: 1280,
    height: 960,
    alt: "民族高大. 고대의 기개로 세종의 정신으로. 이 탁류의 역사를 정화시키지 못한다면 우리는 후세의 영원한 저주를 면치 못하리라. 고려대학교 세종캠퍼스 학생총회",
    duration: 5000,
  },
  {
    title: "피켓 앞면",
    src: "/sejong-picket-front.png",
    width: 1600,
    height: 1127,
    alt: "고대의 氣槪와 세종의 智慧로. 고려대학교 세종캠퍼스 학생총회",
    duration: 5000,
  },
  {
    title: "피켓 뒷면",
    src: "/sejong-picket-back.png",
    width: 1600,
    height: 1127,
    alt: "고려대학교 세종캠퍼스 학생총회. 1. 대법원장 탄핵소추안 통과에 대한 규탄 결의에 관한 건. 2. 결의 안건의 결과에 따른 후속 행동의 전반적인 사항을 중앙운영위원회로 위임하는 것에 관한 건.",
    duration: 10000,
  },
];

const paper = ref<HTMLCanvasElement>();
const signed = ref(false);
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const reduced = ref(motion.matches);
const index = ref(0);
const current = computed(() => prints[index.value]);
const viewer = ref<HTMLDialogElement>();
const expanded = ref(false);
const paused = ref(true);
const hidden = ref(document.hidden);
const touching = ref(false);
const visibility = () => (hidden.value = document.hidden);
let cancel: (() => void) | undefined;

// 현재 포스터 위에 획을 재생하고 이전 재생 상태를 정리한다.
function write(instant = false) {
  cancel?.();
  signed.value = false;
  if (paper.value)
    cancel = writePicket(paper.value, instant, () => (signed.value = true));
}

// 사용자가 동작 줄이기 설정을 바꾸면 재생 방법도 갱신한다.
function preference() {
  reduced.value = motion.matches;
  if (reduced.value) {
    paused.value = true;
    write(true);
  }
}
onMounted(() => {
  document.addEventListener("visibilitychange", visibility);
  motion.addEventListener("change", preference);
  write(reduced.value);
});
onUnmounted(() => {
  cancel?.();
  document.removeEventListener("visibilitychange", visibility);
  motion.removeEventListener("change", preference);
});

// 선택한 인쇄물을 크게 볼 수 있도록 대화상자를 연다.
function openGallery() {
  index.value = 0;
  paused.value = reduced.value;
  expanded.value = true;
  viewer.value?.showModal();
}

// 이동한 방향에 따라 다음 인쇄물을 선택한다.
function step(direction: number) {
  index.value = (index.value + direction + prints.length) % prints.length;
}
watchEffect((cleanup) => {
  if (paused.value || !expanded.value || hidden.value || touching.value) return;
  const timer = window.setTimeout(() => step(1), current.value.duration);
  cleanup(() => window.clearTimeout(timer));
});
let start: Touch | undefined;

// 가로 이동을 판단할 터치 시작점을 보관한다.
function touchStart(event: TouchEvent) {
  touching.value = true;
  start = event.touches.length === 1 ? event.touches[0] : undefined;
}

// 세로 스크롤과 가로 넘김을 구분한다.
function touchEnd(event: TouchEvent) {
  touching.value = event.touches.length > 0;
  if (!start) return;
  const dx = event.changedTouches[0].clientX - start.clientX;
  const dy = event.changedTouches[0].clientY - start.clientY;
  start = undefined;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
    if (event.cancelable) event.preventDefault();
    step(dx < 0 ? 1 : -1);
  }
}
</script>

<template>
  <figure>
    <div
      class="inscription"
      role="img"
      aria-label="고대의 기개와 세종의 지혜로"
    >
      <canvas ref="paper" width="1900" height="825" aria-hidden="true">
        고대의 氣槪와 세종의 智慧로
      </canvas>
      <svg
        v-if="signed"
        class="seal"
        aria-hidden="true"
        viewBox="0 0 36 66"
        fill="none"
        stroke="currentColor"
        stroke-width="2.6"
        stroke-linejoin="round"
      >
        <path d="M3 3L32 2L33 62L4 64Z" />
        <path
          d="M8 9H28M17 5L19 9M12 13H24V17H12ZM9 30V21H27V30H24M14 25H21V29H14ZM8 43L28 42M18 35Q19 50 8 57M18 44Q20 52 28 57"
        />
      </svg>
    </div>
    <figcaption>
      <button v-if="hasPrints" @click="openGallery">
        <Images :size="16" />포스터·피켓 보기
      </button>
      <button v-if="!reduced" @click="write()">
        <RotateCcw :size="15" />다시 쓰기
      </button>
    </figcaption>
    <dialog
      v-if="hasPrints"
      ref="viewer"
      :aria-label="'고려대학교 세종캠퍼스 학생총회 ' + current.title"
      @click.self="viewer?.close()"
      @close="expanded = false"
      @keydown.left.prevent="step(-1)"
      @keydown.right.prevent="step(1)"
      @touchstart.passive="touchStart"
      @touchend="touchEnd"
      @touchcancel="touching = false"
    >
      <div class="toolbar">
        <button aria-label="이전" @click="step(-1)">
          <ArrowLeft :size="20" />
        </button>
        <span aria-live="polite"
          >{{ current.title }}　{{ index + 1 }} / {{ prints.length }}</span
        >
        <button aria-label="다음" @click="step(1)">
          <ArrowRight :size="20" />
        </button>
        <button
          :aria-label="paused ? '자동 넘김 재생' : '자동 넘김 일시정지'"
          @click="paused = !paused"
        >
          <Play v-if="paused" :size="15" fill="currentColor" />
          <Pause v-else :size="15" fill="currentColor" />
        </button>
        <button aria-label="닫기" autofocus @click="viewer?.close()">
          <X :size="23" />
        </button>
      </div>
      <img
        v-if="expanded"
        :src="current.src"
        :alt="current.alt"
        :width="current.width"
        :height="current.height"
      />
    </dialog>
  </figure>
</template>

<style scoped>
figure {
  min-width: 0;
  user-select: none;
}
.inscription {
  position: relative;
  isolation: isolate;
  padding-block: 6% 4%;
}
.inscription::before {
  content: "";
  position: absolute;
  width: 78%;
  aspect-ratio: 265/160;
  top: 50%;
  left: 54%;
  z-index: -1;
  opacity: 0.074;
  background: url("/korea-university.png") no-repeat center 69.7% / 100% auto;
  clip-path: polygon(10% 0, 88% 0, 87% 80%, 72% 100%, 31% 100%, 10% 70%);
  filter: grayscale(1);
  mix-blend-mode: multiply;
  transform: translate(-50%, -50%) rotate(-8deg);
}
canvas {
  display: block;
  width: 100%;
  height: auto;
}
.seal {
  position: absolute;
  width: 4%;
  right: 3.6%;
  bottom: 7%;
  color: var(--ku);
  transform: rotate(-4deg);
}
@media (prefers-reduced-motion: no-preference) {
  .seal {
    animation: stamp 240ms ease-out;
  }
}
@keyframes stamp {
  from {
    opacity: 0;
    transform: scale(1.3) rotate(-4deg);
  }
  70% {
    opacity: 1;
    transform: scale(0.96) rotate(-4deg);
  }
}
figcaption,
.toolbar {
  display: flex;
  align-items: center;
}
figcaption {
  justify-content: center;
  gap: 16px;
}
button {
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 13px;
  gap: 6px;
  font-weight: 560;
}
figcaption button + button::before {
  content: "";
  width: 1px;
  height: 12px;
  background: var(--line);
  margin-right: 10px;
}
dialog {
  touch-action: pan-y pinch-zoom;
}
.toolbar {
  color: var(--paper);
  font-size: 14px;
}
.toolbar button {
  width: 44px;
}
.toolbar button:last-child {
  margin-left: auto;
}
@media (max-width: 780px) {
  .inscription {
    padding-block: 3% 2%;
  }
}
</style>
