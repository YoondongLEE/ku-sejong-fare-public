<!-- 공개 가능한 신청·후원 정보만 목록 또는 완료 대화로 표시한다. -->
<script setup lang="ts">
import type { SiteState } from "../models";
import { isExpenseKind } from "../requests/travel";
import PostNotes, { type Post } from "../funding/PostNotes.vue";
import CompletedThread from "../community/CompletedThread.vue";
import RequestReport from "../funding/RequestReport.vue";
import { requestNumber } from "../shared/requestNumber";
import { RouterLink } from "vue-router";
import { ChevronRight } from "lucide-vue-next";

export type Entry = {
  studentPost?: Post;
  sponsors?: (Post | null)[];
  goal?: number;
  funded?: number;
  sponsorPost?: Post;
  thanks?: string;
  id: number;
  direction: string;
  methods: string;
  amount: number;
};

defineProps<{
  rows: Entry[];
  completed: boolean;
  conversation?: boolean;
  canSponsor: boolean;
  member: SiteState;
}>();
defineEmits(["report"]);
// Keep each contribution in transfer order, including anonymous ones.

// 단독 후원과 분할 후원을 같은 목록 구조로 표시한다.
function completedSponsors(row: Entry) {
  return row.sponsors?.length ? row.sponsors : [row.sponsorPost];
}
</script>

<template>
  <ul :class="{ conversations: conversation }">
    <li v-for="row in rows" :key="row.id">
      <component
        :is="!completed && canSponsor ? RouterLink : 'div'"
        class="entry"
        :to="!completed && canSponsor ? '/fare?request=' + row.id : undefined"
      >
        <span class="number">{{ requestNumber(row.id) }}</span>
        <span>{{ row.direction }}</span>
        <span class="methods">{{
          isExpenseKind(row.direction) ? "실비" : row.methods
        }}</span>
        <b
          >{{ !completed && row.funded ? "잔액 " : ""
          }}{{ row.amount.toLocaleString("ko-KR") }}원
          <template v-if="!completed && canSponsor">
            <span class="sr-only">후원 게시판에서 보기</span>
            <ChevronRight :size="16" aria-hidden="true" />
          </template>
        </b>
        <CompletedThread
          v-if="conversation"
          :row="row"
          :sponsors="completedSponsors(row)"
        />
        <template v-else>
          <PostNotes :student="row.studentPost" />
          <PostNotes
            v-for="(post, i) in completed ? completedSponsors(row) : []"
            :key="i"
            :sponsor="post"
            completed
          />
          <PostNotes v-if="completed && row.thanks" :thanks="row.thanks" />
        </template>
      </component>
      <RequestReport
        :expense="isExpenseKind(row.direction)"
        v-if="
          !completed &&
          member.role !== 'admin' &&
          !(
            member.role === 'student' &&
            member.rows?.some((r) => r.id === row.id)
          )
        "
        :id="row.id"
        :eligible="
          member.role === 'alumni' || member.verification === 'APPROVED'
        "
        @report="$emit('report', $event)"
      />
    </li>
  </ul>
</template>

<style scoped>
li {
  border-bottom: 1px solid var(--line);
  font-size: 15px;
  font-weight: 550;
}
.entry {
  display: grid;
  grid-template-columns: minmax(4ch, auto) 3.3em minmax(0, 1fr) auto;
  gap: clamp(8px, 1.3vw, 18px);
  row-gap: 6px;
  align-items: center;
  min-height: 49px;
  padding: 10px 0;
}
.entry b {
  display: flex;
  gap: 4px;
  align-items: center;
}
a.entry svg,
a.entry:is(:hover, :focus-visible, :active) .number {
  color: var(--ku);
}
a.entry:is(:hover, :focus-visible, :active) b {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.methods,
.number {
  font-size: 14px;
  font-weight: 500;
  color: var(--ink);
}
.number,
b {
  white-space: nowrap;
}
.conversations .entry {
  padding-block: 18px 20px;
  row-gap: 14px;
  column-gap: 10px;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
}
.conversations .number {
  background: #eeeae2;
  border-radius: 5px;
  padding: 2px 6px;
  font-weight: 650;
}
.conversations .methods {
  color: #655f59;
}
.conversations .entry > b {
  font-size: 17px;
  letter-spacing: -0.03em;
}
@media (max-width: 780px) {
  li {
    font-size: 14px;
  }
  .number,
  .methods {
    font-size: 13px;
  }
}
</style>
