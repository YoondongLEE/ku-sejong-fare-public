<!-- 전체 마감 후에도 공개 통계와 대화를 볼 수 있도록 감사 편지를 별도로 펼친다. -->
<script setup lang="ts">
import type { SiteState } from "../models";
import { nextTick, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ChevronDown, ChevronUp, Mail } from "lucide-vue-next";
import AssemblyResults from "./AssemblyResults.vue";
import AssemblyGallery from "../community/AssemblyGallery.vue";
import Home from "./Home.vue";
import HomeLists from "./HomeLists.vue";
import type { Entry } from "./HomeEntries.vue";
import letter from "../assets/hanyun-letter.webp";
import text from "../assets/closing-letter.txt?raw";

defineProps<{
  member: SiteState;
  lists?: { completed: Entry[]; waiting: Entry[] };
}>();
const paragraphs = text
  .trim()
  .split("\n\n")
  .map((p) => p.replaceAll("\n", " "));
const expanded = ref(false);
const route = useRoute();
const router = useRouter();
const conversations = ref<InstanceType<typeof HomeLists>>();
watch(
  [conversations, () => route.hash],
  ([list, hash], [, previous]) => {
    if (hash === "#hearts") list?.showCompleted();
    else if (previous === "#hearts") list?.closeList();
  },
  { flush: "post" },
);

// 전체 대화 창을 닫고 홈의 탐색 상태를 맞춘다.
function dismissConversations() {
  if (route.hash === "#hearts")
    router.replace({ query: route.query, hash: "" });
}
const toggle = ref<HTMLButtonElement>();

// 편지를 접은 뒤 원래 펼침 위치로 돌아간다.
async function closeLetter() {
  expanded.value = false;
  await nextTick();
  toggle.value?.focus({ preventScroll: true });
  toggle.value?.scrollIntoView({ block: "start" });
}
</script>

<template>
  <Home :m="member" :lists="lists">
    <template #gallery>
      <div class="farewell">
        <div class="greeting">
          <p class="closing-label">학생총회 참석 비용 지원 종료</p>
          <p class="gratitude">함께해 주셔서 감사합니다.</p>
        </div>
        <AssemblyGallery />
        <button
          ref="toggle"
          class="letter-toggle"
          :aria-expanded="expanded"
          aria-controls="letter-content"
          @click="expanded = !expanded"
        >
          <Mail :size="19" />감사 인사
          <span
            >{{ expanded ? "접기" : "펼치기" }}
            <ChevronUp v-if="expanded" :size="16" />
            <ChevronDown v-else :size="16" />
          </span>
        </button>
        <div id="letter-content" v-show="expanded">
          <article v-if="expanded" aria-labelledby="letter-title">
            <img
              class="handwriting"
              :src="letter"
              width="1620"
              height="7701"
              alt=""
            />
            <div class="sr-only">
              <h2 id="letter-title">{{ paragraphs[0] }}</h2>
              <p v-for="(part, index) in paragraphs.slice(1)" :key="index">
                {{ part }}
              </p>
            </div>
          </article>
          <button class="fold" @click="closeLetter">
            감사 인사 접기<ChevronUp :size="16" />
          </button>
        </div>
      </div>
    </template>
    <template #lists>
      <div class="closing">
        <AssemblyResults />
        <HomeLists
          ref="conversations"
          @dismiss="dismissConversations"
          completed-only
          :lists="lists"
          :member="member"
          :can-sponsor="false"
        />
      </div>
    </template>
  </Home>
  <slot />
</template>

<style scoped>
.closing {
  max-width: 880px;
  margin-inline: auto;
}
.farewell {
  min-width: 0;
}
.greeting {
  text-align: center;
  margin-bottom: 16px;
}
.closing-label {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 13px;
  font-size: 15px;
  color: #815644;
  font-weight: 620;
  letter-spacing: 0.025em;
}
.closing-label::before,
.closing-label::after {
  content: "";
  width: 34px;
  height: 1px;
  background: #bd9a76;
}
.gratitude {
  margin-top: 14px;
  font-size: clamp(29px, 3.2vw, 40px);
  font-weight: 800;
  line-height: 1.32;
  color: var(--ku);
  letter-spacing: -0.067em;
}
.letter-toggle,
.fold {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--ku);
}
.letter-toggle {
  width: 100%;
  min-height: 60px;
  margin-top: 12px;
  border-block: 1px solid var(--line);
  border-radius: 0;
  font-size: 18px;
  font-weight: 700;
  gap: 8px;
  scroll-margin-top: 16px;
}
.letter-toggle span {
  display: flex;
  align-items: center;
  margin-left: auto;
  font-size: 14px;
  color: var(--ink);
  font-weight: 650;
  gap: 5px;
}
.fold {
  margin: 14px auto 0;
  font-size: 14px;
}
#letter-content {
  padding-block: clamp(18px, 3vw, 32px) 8px;
  border-bottom: 1px solid var(--line);
}
article {
  max-width: 620px;
  margin-inline: auto;
  position: relative;
  background: #fffbf5;
  box-shadow:
    0 0 0 1px #80523010,
    0 2px 5px #6a3c2212,
    0 14px 34px -10px #713e221e;
}
.handwriting {
  display: block;
  width: 100%;
  height: auto;
}
@media (min-width: 901px) {
  .farewell:has(.letter-toggle[aria-expanded="true"]) + :deep(.invitation) {
    align-self: start;
    position: sticky;
    top: 16px;
  }
}
@media (max-width: 900px) {
  .farewell {
    padding-top: 12px;
  }
  .closing-label {
    font-size: 13px;
    gap: 9px;
  }
  .closing-label::before,
  .closing-label::after {
    width: 24px;
  }
  .gratitude {
    font-size: clamp(23px, 6.95vw, 37px);
    margin: 8px 0 12px;
  }
}
@media (max-width: 360px) {
  .letter-toggle {
    font-size: 16px;
    gap: 4px;
  }
  .letter-toggle span {
    font-size: 13px;
  }
}
@media (max-width: 480px) {
  article {
    margin-inline: -8px;
  }
}
</style>
