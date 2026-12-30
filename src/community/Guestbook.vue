<!-- 응원 글을 후원 횟수와 공개 정보 순으로 정렬한 뒤 실제 지면 높이에 맞춰 나눈다. -->
<script setup lang="ts">
import {
  computed,
  h,
  onMounted,
  onUnmounted,
  ref,
  render,
  shallowRef,
  watch,
} from "vue";
import GuestbookEntry from "./GuestbookEntry.vue";
import { paginate, type BookEntry } from "./guestbookPages";
import PageTurns from "../shared/PageTurns.vue";
import "@fontsource/nanum-pen-script/400.css";
import type { Entry } from "../home/HomeEntries.vue";
import type { Post } from "../funding/PostNotes.vue";

export type Signature = Omit<Post, "message"> & {
  count: number;
  messages: string[];
};
const props = defineProps<{ completed: Entry[]; groups?: Signature[] }>();

// 그룹 정보가 없을 때는 동명이인을 합치지 않고 한 후원씩 표시한다.
function singleTransfer(post?: Post | null): Signature {
  const department = post?.department?.trim();
  const cohort = post?.cohort?.trim();
  const name = department && cohort ? post?.name?.trim() : undefined;
  const message = post?.message?.trim();
  return {
    name,
    department,
    cohort,
    count: 1,
    messages: message ? [message] : [],
  };
}

// 후원 횟수가 같을 때 공개한 정보와 메시지 여부로 순서를 정한다.
function disclosureRank(row: Signature) {
  if (row.department && row.cohort) return row.name ? 3 : 2;
  return row.messages.length ? 1 : 0;
}
const entries = computed(() => {
  const rows =
    props.groups ??
    props.completed
      .flatMap((row) =>
        row.sponsors?.length
          ? row.sponsors.map(singleTransfer)
          : [singleTransfer(row.sponsorPost)],
      )
      .reverse();
  return [...rows].sort(
    (a, b) =>
      b.count - a.count ||
      disclosureRank(b) - disclosureRank(a) ||
      Number(!!b.messages.length) - Number(!!a.messages.length),
  );
});
const single = window.matchMedia("(max-width: 900px)");
const narrow = ref(single.matches);
const pages = shallowRef<BookEntry[][]>([]);
const pageCount = computed(() => pages.value.length);
const sides = computed(() => (narrow.value ? 1 : 2));
const spreads = computed(() => Math.ceil(pageCount.value / sides.value));
const spread = ref(1);
const first = computed(() => (spread.value - 1) * sides.value);
const leaves = computed(() =>
  Array.from(
    { length: sides.value },
    (_, i) => pages.value[first.value + i] ?? [],
  ),
);

// 한 쪽과 양면 보기에 맞는 현재 위치를 표시한다.
function pageLabel(n: number) {
  const start = (n - 1) * sides.value + 1;
  return narrow.value || start === pageCount.value
    ? start
    : start + "–" + (start + 1);
}

const root = ref<HTMLElement>();
const probe = ref<HTMLElement>();

// 실제 글꼴과 너비로 높이를 측정한 뒤 방명록을 다시 나눈다.
function layout() {
  const box = probe.value;
  if (!box?.clientWidth) return;
  const anchor = leaves.value[0]?.[0];
  const rows = entries.value.map((post, i) => ({
    post,
    number: i + 1,
    offset: 0,
    messages: post.messages,
  }));
  const row = (entry: BookEntry) =>
    h(GuestbookEntry, { entry, showCount: !!props.groups });
  // Measure the real typography in one layout pass. Treat every signature
  // as a first row to reserve the ribbon space even when a page break moves.
  render(
    h(
      "div",
      rows.map((entry) => h("ol", [row(entry)])),
    ),
    box,
  );
  const heights = Array.from(
    box.firstElementChild!.children,
    (el) => el.getBoundingClientRect().height,
  );
  const result = paginate(
    rows,
    heights,
    box.parentElement!.clientHeight - 1,
    (part) => {
      render(h("ol", [row(part)]), box);
      return box.firstElementChild!.getBoundingClientRect().height;
    },
    !single.matches,
  );
  render(null, box);
  narrow.value = single.matches;
  pages.value = result;
  // Keep the current donor in view across rotations and font changes.
  let index = 0;
  if (anchor) {
    for (let i = 0; i < result.length; i++) {
      const top = result[i][0];
      if (
        top.number > anchor.number ||
        (top.number === anchor.number && top.offset > anchor.offset)
      )
        break;
      index = i;
    }
  }
  spread.value = Math.floor(index / sides.value) + 1;
}
const observer = new ResizeObserver(layout);
watch(entries, layout, { flush: "post" });
onMounted(async () => {
  observer.observe(probe.value!.parentElement!);
  document.fonts.addEventListener("loadingdone", layout);
  layout();
  await document.fonts.ready;
  if (location.hash === "#guestbook")
    root.value?.scrollIntoView({ block: "start" });
});
onUnmounted(() => {
  observer.disconnect();
  document.fonts.removeEventListener("loadingdone", layout);
});
</script>

<template>
  <div
    class="guestbook"
    ref="root"
    id="guestbook"
    role="region"
    aria-labelledby="guest-title"
  >
    <div class="crest" aria-hidden="true">
      <svg
        v-for="side in 2"
        :key="side"
        viewBox="0 0 76 40"
        fill="currentColor"
      >
        <path
          d="M75 37Q44 36 17 9"
          fill="none"
          stroke="currentColor"
          stroke-width="1.1"
        />
        <path
          d="M24 16Q14 14 8 1Q20 4 24 16M34 23Q27 14 30 5Q38 14 34 23M43 28Q38 16 43 11Q48 20 43 28M54 33Q50 23 55 17Q60 27 54 33M65 35Q62 27 69 21Q71 30 65 35M34 23Q22 27 13 20Q23 17 34 23M44 29Q33 35 24 29Q32 26 44 29M55 33Q45 41 36 37Q44 32 55 33M65 35Q59 41 50 40Q56 35 65 35"
        />
      </svg>
      <img src="/korea-university.png" width="26" height="34" alt="" />
    </div>
    <h2 id="guest-title">함께해 주신 선배님들</h2>
    <p class="thanks">후배들의 발걸음에 마음을 보태 주셔서 감사합니다.</p>

    <div class="binding">
      <div class="ribbon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path
            d="M12 1Q12 12 22 12Q12 12 12 23Q12 12 2 12Q12 12 12 1Z"
            fill="currentColor"
          />
        </svg>
      </div>
      <div class="spread">
        <div v-for="(leaf, side) in leaves" :key="side" class="leaf">
          <div
            class="leaf-body"
            role="group"
            :aria-label="`방명록 ${first + side + 1}쪽`"
          >
            <div
              v-if="side === 0"
              class="probe"
              :ref="(el) => (probe = el as HTMLElement)"
              aria-hidden="true"
              inert
            ></div>
            <ol v-if="leaf.length">
              <GuestbookEntry
                v-for="entry in leaf"
                :key="entry.number"
                :entry="entry"
                :show-count="!!groups"
              />
            </ol>
          </div>
          <div v-if="leaf.length" class="folio" aria-hidden="true">
            {{ first + side + 1 }}
            <span v-if="pages[first + side + 1]?.[0]?.offset"
              >다음 쪽에 계속</span
            >
          </div>
        </div>
      </div>
    </div>
    <PageTurns
      v-model="spread"
      label="방명록"
      :pages="spreads"
      :page-count="pageCount"
      :page-label="pageLabel"
    >
      전체 {{ pageCount }}쪽 중 {{ pageLabel(spread) }}쪽
    </PageTurns>
  </div>
</template>

<style scoped src="../styles/Guestbook.css"></style>
