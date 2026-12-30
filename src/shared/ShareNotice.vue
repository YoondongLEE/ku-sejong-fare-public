<!-- 기기 공유 기능과 직접 복사 안내에 같은 공개 주소를 쓴다. -->
<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { Check, Link2, Megaphone, Share2 } from "lucide-vue-next";
import { displayTime } from "../home/deadlines";

const props = defineProps<{
  closes?: string | null;
  closed: boolean;
  booking: boolean;
}>();
const cutoff = computed(() => {
  if (!props.closes) return "";
  const time = displayTime(props.closes);
  return props.closed
    ? `신규 신청은 ${time}에 마감됐습니다.`
    : `신규 신청은 ${time}까지 받습니다.`;
});
const continued = "신청 마감 후에도 기존 신청 건은 계속 후원할 수 있습니다.";

// Share the public home page even in the demo. Never include session or route data.
const url = "https://ku-sejong-fare.pages.dev/";
const canShare = typeof navigator.share === "function";
const copied = ref(false);
const manual = ref(false);
let reset: ReturnType<typeof setTimeout>;
onUnmounted(() => clearTimeout(reset));

// 기기 공유를 우선 시도하고 사용할 수 없으면 주소 복사를 안내한다.
async function share() {
  if (canShare) {
    try {
      await navigator.share({
        title: "고려대학교 세종캠퍼스 학생총회 참석 비용 지원",
        text: [
          cutoff.value,
          cutoff.value && props.booking && continued,
          "학생들의 총회 이야기도 만나 보세요.",
        ]
          .filter(Boolean)
          .join(" "),
        url,
      });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    manual.value = false;
    copied.value = true;
    clearTimeout(reset);
    reset = setTimeout(() => (copied.value = false), 2500);
  } catch {
    copied.value = false;
    manual.value = true;
  }
}
</script>

<template>
  <aside class="share-notice" aria-label="참석 비용 지원 공유 안내">
    <strong
      ><Megaphone :size="18" aria-hidden="true" />{{
        cutoff ? "신청 마감 안내" : "학생총회 안내"
      }}</strong
    >
    <div class="updates">
      <p v-if="cutoff">
        <b>{{ cutoff }}</b> <template v-if="booking">{{ continued }}</template>
      </p>
      <p>
        <RouterLink to="/stories#album"><b>학생들의 총회 이야기</b></RouterLink
        >에 현장 사진과 소감을 남겨 주세요.
      </p>
      <p class="spread">
        참석한 학우들과 후배들을 응원해 주실 선배님들께도 널리 알려 주세요.
      </p>
    </div>
    <button type="button" @click="share" aria-live="polite">
      <Check v-if="copied" :size="16" aria-hidden="true" />
      <Share2 v-else-if="canShare" :size="16" aria-hidden="true" />
      <Link2 v-else :size="16" aria-hidden="true" />
      {{ copied ? "복사 완료" : canShare ? "공유하기" : "링크 복사" }}
    </button>
    <p v-if="manual" class="manual" role="status">
      아래 주소를 길게 누르거나 선택해 복사해 주세요.
      <span>{{ url }}</span>
    </p>
  </aside>
</template>

<style scoped>
.share-notice {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0 18px;
  padding: 14px 14px 14px 20px;
  margin-bottom: 26px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--ku) 5%, var(--paper));
}
strong,
b {
  color: var(--ku);
}
strong {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  border-right: 1px solid color-mix(in srgb, var(--ku) 22%, transparent);
  padding-right: 18px;
}
.updates {
  display: grid;
  gap: 5px;
}
.spread {
  font-size: 14px;
  font-weight: 450;
}
p {
  font-size: 15px;
  line-height: 1.5;
  font-weight: 550;
  text-wrap: pretty;
}
button {
  min-height: 44px;
  padding: 0 6px;
  gap: 6px;
  font-size: 14px;
  color: var(--ku);
  border: none;
  background: transparent;
}
button:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
.manual {
  grid-column: 1 / -1;
  font-size: 14px;
  padding-block: 6px;
}
.manual span {
  display: block;
  user-select: all;
  -webkit-user-select: all;
}
@media (max-width: 700px) {
  .share-notice {
    grid-template-columns: 1fr auto;
    padding: 0 14px 13px;
    margin-bottom: 16px;
  }
  strong {
    border: none;
  }
  button {
    grid-area: 1 / 2;
    margin-right: -6px;
  }
  .updates,
  p {
    grid-column: 1 / -1;
    font-size: 14px;
  }
  .spread {
    font-size: 13px;
  }
}
</style>
