<script setup lang="ts">
import Carpool from "./Carpool.vue";
import { actor } from "./api";
import PostNotes, { type Post } from "./PostNotes.vue";
import RequestReport from "./RequestReport.vue";
import { reactive } from "vue";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Clock3,
} from "lucide-vue-next";

type Entry = {
  studentPost?: Post;
  sponsorPost?: Post;
  thanks?: string;
  id: number;
  direction: string;
  methods: string;
  amount: number;
};
const groups = [
  {
    key: "waiting",
    title: "매칭 대기",
    icon: Clock3,
    empty: "매칭을 기다리는 신청이 없습니다.",
  },
  {
    key: "completed",
    title: "지원 완료",
    icon: CircleCheck,
    empty: "아직 수령을 확인한 신청이 없습니다.",
  },
] as const;
defineProps<{
  lists?: Record<(typeof groups)[number]["key"], Entry[]>;
  canSponsor: boolean;
  member: any;
}>();
defineEmits(["sponsor", "send"]);
const size = 5;
const visible = reactive({ waiting: size, completed: 0 });
</script>

<template>
  <div
    class="home-lists"
    :class="{
      early: !lists,
      triple: lists && !member.ended && member.publicCarpools,
    }"
  >
    <template v-for="{ key, title, icon, empty } in groups" :key="key">
      <Carpool
        v-if="key === 'completed' && !member.ended && member.publicCarpools"
        :key="actor + (member.role || '')"
        role="region"
        aria-labelledby="list-carpool"
        compact
        :guest="!member.role || actor === 'guest'"
        :public-posts="member.publicCarpools"
        :admin="member.role === 'admin'"
        :ended="member.ended"
        :deadline="member.deadline"
      />
      <div
        v-if="lists"
        role="region"
        :aria-labelledby="'list-' + key"
        :class="key"
      >
        <div class="between">
          <h3 :id="'list-' + key">
            <component :is="icon" :size="19" />{{ title }}
            <span class="list-count"
              >{{ lists[key].length.toLocaleString("ko-KR") }}건</span
            >
          </h3>
          <button
            v-if="key === 'waiting' && canSponsor && lists[key].length"
            class="sponsor"
            @click="$emit('sponsor')"
          >
            후원하기 <ArrowRight :size="16" />
          </button>
          <button
            v-if="key === 'completed'"
            class="toggle-completed"
            :aria-expanded="visible.completed > 0"
            :aria-label="
              visible.completed ? '지원 완료 접기' : '지원 완료 펼치기'
            "
            @click="visible.completed = visible.completed ? 0 : size"
          >
            {{ visible.completed ? "접기" : "펼치기" }}
            <ChevronUp v-if="visible.completed" :size="16" />
            <ChevronDown v-else :size="16" />
          </button>
        </div>
        <template v-if="visible[key]">
          <p v-if="!lists[key].length">{{ empty }}</p>
          <ul v-else>
            <li v-for="row in lists[key].slice(0, visible[key])" :key="row.id">
              <span class="number">#{{ String(row.id).padStart(3, "0") }}</span>
              <span>{{ row.direction }}</span>
              <span class="methods">{{ row.methods }}</span>
              <b>{{ row.amount.toLocaleString("ko-KR") }}원</b>
              <PostNotes
                :student="row.studentPost"
                :sponsor="row.sponsorPost"
                :thanks="row.thanks"
                :completed="key === 'completed'"
              />
              <RequestReport
                v-if="
                  member.role !== 'admin' &&
                  !(
                    member.role === 'student' &&
                    member.rows?.some((r: any) => r.id === row.id)
                  )
                "
                :id="row.id"
                :completed="key === 'completed'"
                :eligible="
                  member.role === 'alumni' || member.verification === 'APPROVED'
                "
                @report="$emit('send', 'report', $event)"
              />
            </li>
          </ul>
          <button
            v-if="visible[key] < lists[key].length"
            class="more"
            :aria-label="title + ' 더 보기'"
            @click="visible[key] += size"
          >
            더 보기 <ChevronDown :size="16" />
          </button>
          <button
            v-else-if="key === 'waiting' && visible[key] > size"
            class="more"
            :aria-label="title + ' 접기'"
            @click="visible[key] = size"
          >
            접기 <ChevronUp :size="16" />
          </button>
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.home-lists {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7%;
  padding: 22px 0;
  border-bottom: 1px solid var(--line);
  font-variant-numeric: tabular-nums;
}
.between {
  min-height: 44px;
  border-bottom: 1px solid var(--line);
}
h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 18px;
}
.list-count {
  padding: 1px 8px;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 650;
  white-space: nowrap;
}
.completed h3,
.toggle-completed {
  color: var(--ink);
}
.completed .between {
  position: relative;
}
.toggle-completed::after {
  content: "";
  position: absolute;
  inset: 0;
}
li {
  display: grid;
  grid-template-columns: minmax(4ch, auto) 3.3em 1fr auto;
  gap: clamp(8px, 1.3vw, 18px);
  row-gap: 6px;
  align-items: center;
  min-height: 49px;
  padding: 10px 0;
  font-size: 15px;
  font-weight: 550;
  border-bottom: 1px solid var(--line);
}
.methods,
.number,
.more {
  font-size: 14px;
  font-weight: 500;
  color: var(--ink);
}
.number,
b {
  white-space: nowrap;
}
button {
  font-size: 14px;
  min-height: 44px;
  border: none;
  background: transparent;
  padding: 0;
  gap: 5px;
}
.sponsor {
  color: var(--ku);
}
.more {
  width: 100%;
}
p {
  text-align: center;
  padding: 26px 0;
}
.home-lists.early {
  grid-template-columns: minmax(0, 1fr);
}
.home-lists.triple {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3%;
}
@media (max-width: 1060px) {
  .home-lists.triple {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
}
@media (max-width: 780px) {
  .home-lists {
    grid-template-columns: 1fr;
    gap: 16px;
    padding: 14px 0;
  }
  li {
    font-size: 14px;
  }
  .number,
  .methods {
    font-size: 13px;
  }
}
</style>
