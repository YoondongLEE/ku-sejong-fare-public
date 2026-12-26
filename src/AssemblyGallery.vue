<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watchEffect } from "vue";
import { ArrowLeft, ArrowRight, Pause, Play, X } from "lucide-vue-next";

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

const index = ref(0);
const leaving = ref<number>();
const current = computed(() => prints[index.value]);
const viewer = ref<HTMLDialogElement>();
const expanded = ref(false);
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const paused = ref(motion.matches);
const hovering = ref(false);
const hidden = ref(document.hidden);
const touching = ref(false);
const visibility = () => (hidden.value = document.hidden);
const preference = () => (paused.value = motion.matches);
onMounted(() => {
  document.addEventListener("visibilitychange", visibility);
  motion.addEventListener("change", preference);
});
onUnmounted(() => {
  document.removeEventListener("visibilitychange", visibility);
  motion.removeEventListener("change", preference);
});

function select(i: number) {
  if (i === index.value) return;
  leaving.value = index.value;
  index.value = i;
}
function step(direction: number) {
  select((index.value + direction + prints.length) % prints.length);
}
watchEffect((cleanup) => {
  if (
    paused.value ||
    expanded.value ||
    hovering.value ||
    hidden.value ||
    touching.value
  )
    return;
  const timer = window.setTimeout(() => step(1), current.value.duration);
  cleanup(() => window.clearTimeout(timer));
});

function pick(i: number) {
  if (index.value !== i) {
    select(i);
    return;
  }
  expanded.value = true;
  viewer.value?.showModal();
}

let start: Touch | undefined;
function touchStart(event: TouchEvent) {
  touching.value = true;
  start = event.touches.length === 1 ? event.touches[0] : undefined;
}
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
  <figure
    aria-label="학생총회 포스터와 공식 피켓"
    aria-roledescription="슬라이드 쇼"
    @keydown.left.prevent="step(-1)"
    @keydown.right.prevent="step(1)"
    @focusin="
      !expanded &&
      ($event.target as HTMLElement).matches(':focus-visible') &&
      (paused = true)
    "
    @touchstart.passive="touchStart"
    @touchend="touchEnd"
    @touchcancel="touching = false"
  >
    <div
      class="stack"
      @pointerenter="hovering = $event.pointerType === 'mouse'"
      @pointerleave="hovering = false"
    >
      <button
        v-for="(print, i) in prints"
        :key="print.src"
        class="sheet"
        :class="{ leaving: leaving === i }"
        :data-position="(i - index + prints.length) % prints.length"
        :aria-label="
          '학생총회 ' + print.title + (index === i ? ' 크게 보기' : ' 보기')
        "
        :aria-describedby="index === i ? 'print-alt' : undefined"
        :tabindex="index === i ? 0 : -1"
        @click="pick(i)"
      >
        <img
          :src="print.src"
          :alt="print.alt"
          :width="print.width"
          :height="print.height"
          :fetchpriority="i === 0 ? 'high' : 'auto'"
          draggable="false"
        />
      </button>
      <span id="print-alt" class="sr-only">{{ current.alt }}</span>
    </div>
    <figcaption>
      <button
        v-for="(print, i) in prints"
        :key="print.title"
        :aria-pressed="i === index"
        @click="select(i)"
      >
        {{ print.title }}
      </button>
      <div class="arrows">
        <button aria-label="이전 이미지" @click="step(-1)">
          <ArrowLeft :size="19" />
        </button>
        <button
          :aria-label="paused ? '자동 넘김 재생' : '자동 넘김 일시정지'"
          @click="paused = !paused"
        >
          <Play v-if="paused" :size="15" fill="currentColor" />
          <Pause v-else :size="15" fill="currentColor" />
        </button>
        <button aria-label="다음 이미지" @click="step(1)">
          <ArrowRight :size="19" />
        </button>
      </div>
    </figcaption>
    <dialog
      ref="viewer"
      :aria-label="'고려대학교 세종캠퍼스 학생총회 ' + current.title"
      @click.self="viewer?.close()"
      @close="expanded = false"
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
        <button aria-label="닫기" autofocus @click="viewer?.close()">
          <X :size="23" />
        </button>
      </div>
      <img :src="current.src" :alt="current.alt" />
    </dialog>
  </figure>
</template>

<style scoped>
figure {
  min-width: 0;
  user-select: none;
  touch-action: pan-y pinch-zoom;
}
.stack {
  position: relative;
  isolation: isolate;
  aspect-ratio: 1.41;
}
.sheet {
  position: absolute;
  width: 78%;
  left: 11%;
  top: 7%;
  height: 83%;
  padding: 0;
  border: none;
  border-radius: 0;
  background: none;
  cursor: pointer;
  transition: transform 620ms cubic-bezier(0.22, 0.72, 0.18, 1);
}
/* Slip the outgoing sheet behind the stack without a sudden layer swap. */
@media (prefers-reduced-motion: no-preference) {
  .sheet.leaving {
    animation: turn 560ms ease-in-out;
  }
}
@keyframes turn {
  0%,
  48% {
    z-index: 4;
  }
  48%,
  52% {
    opacity: 0;
  }
  52%,
  100% {
    z-index: 1;
  }
}
.sheet img {
  width: 100%;
  height: auto;
  box-shadow:
    0 0 0 1px #0001,
    0 6px 15px #0002;
  pointer-events: none;
}
.sheet[data-position="0"] {
  cursor: zoom-in;
  z-index: 3;
  transform: translateY(2%);
}
.sheet[data-position="0"] img {
  box-shadow:
    0 2px 4px #0002,
    0 12px 24px #0003;
}
.sheet[data-position="1"] {
  z-index: 2;
  transform: translateX(10%) rotate(8deg);
}
.sheet[data-position="2"] {
  z-index: 1;
  transform: translateX(-10%) rotate(-8deg);
}
figcaption,
.arrows,
.toolbar {
  display: flex;
  align-items: center;
}
figcaption {
  margin: 10px 0 -8px;
  gap: clamp(10px, 3.6vw, 25px);
  border-top: 1px solid var(--line);
  font-size: 14px;
}
figcaption button,
.toolbar button {
  margin: 0;
  padding: 0;
  min-height: 44px;
  border: none;
  background: none;
  border-radius: 0;
  font-size: inherit;
}
figcaption > button {
  margin-top: -1px;
  border-top: 2px solid transparent;
}
figcaption > button[aria-pressed="true"] {
  color: var(--ku);
  border-color: currentColor;
  font-weight: 800;
}
.arrows,
.toolbar button:last-child {
  margin-left: auto;
}
.arrows button,
.toolbar button {
  width: 42px;
}
.toolbar {
  color: var(--paper);
  font-size: 14px;
}
@media (max-width: 450px) {
  figcaption {
    font-size: 13px;
  }
  .arrows button {
    width: 36px;
  }
}
@media (max-width: 359px) {
  figcaption {
    gap: 8px;
    font-size: 12px;
  }
  .arrows button {
    width: 32px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sheet {
    transition: none;
  }
}
</style>
