<!-- 신청 글과 후원자별 응원, 후배의 감사를 한 신청의 대화로 보여 준다. -->
<script setup lang="ts">
import { Heart } from "lucide-vue-next";
import type { Entry } from "../home/HomeEntries.vue";
import type { Post } from "../funding/PostNotes.vue";

defineProps<{ row: Entry; sponsors: (Post | null | undefined)[] }>();

// 공개가 허용된 후원자 정보로 발신자 표기를 만든다.
function sponsorLabel(post?: Post | null) {
  if (!post?.department || !post.cohort) return "익명의 선배님";
  return [post.department, post.cohort + "학번", post.name, "선배님"]
    .filter(Boolean)
    .join(" ");
}
</script>

<template>
  <div class="thread">
    <div
      v-if="row.studentPost?.department || row.studentPost?.message"
      class="turn"
    >
      <div class="byline">
        후배
        <span v-if="row.studentPost.department">
          · {{ row.studentPost.department }}
          <span v-if="row.studentPost.cohort" class="keep"
            >{{ row.studentPost.cohort }}학번</span
          >
        </span>
      </div>
      <p v-if="row.studentPost.message" class="bubble">
        {{ row.studentPost.message }}
      </p>
    </div>
    <template v-for="(post, index) in sponsors" :key="index">
      <div v-if="post?.message" class="turn senior">
        <div class="byline">{{ sponsorLabel(post) }}</div>
        <p class="bubble">{{ post.message }}</p>
      </div>
      <div v-else class="support">
        <Heart :size="14" fill="currentColor" aria-hidden="true" />
        <span>{{ sponsorLabel(post) }}이 후원했습니다.</span>
      </div>
    </template>
    <div v-if="row.thanks" class="turn">
      <div class="byline">후배의 감사 인사</div>
      <p class="bubble">{{ row.thanks }}</p>
    </div>
  </div>
</template>

<style scoped>
.thread {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.turn {
  max-width: 86%;
  justify-self: start;
  display: grid;
  justify-items: start;
  gap: 4px;
}
.byline,
.support {
  font-size: 13px;
  font-weight: 650;
  line-height: 1.45;
}
.byline span {
  color: #655f59;
  font-weight: 500;
}
.bubble {
  padding: 10px 14px;
  border-radius: 3px 16px 16px;
  background: white;
  box-shadow: inset 0 0 0 1px #e6e1d9;
  font-size: 15px;
  font-weight: 450;
  line-height: 1.55;
  white-space: pre-wrap;
  text-wrap: pretty;
}
.senior {
  justify-self: end;
  justify-items: end;
}
.senior .byline {
  color: var(--ku);
  text-align: right;
}
.senior .bubble {
  border-radius: 16px 3px 16px 16px;
  background: var(--ku);
  color: white;
  box-shadow: none;
}
.support {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-self: end;
  color: #655f59;
  font-weight: 500;
}
.support svg {
  flex: none;
  color: var(--ku);
}
</style>
