<!-- 홈 요약과 전체 보기에서 같은 신청 목록을 공유한다. -->
<script setup lang="ts">
import type { SiteState } from "../models";
import Carpool from "../community/Carpool.vue";
import { actor } from "../api";
import HomeEntries, { type Entry } from "./HomeEntries.vue";
import { computed, ref, watch } from "vue";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  ChevronUp,
  CircleCheck,
  Clock3,
} from "lucide-vue-next";

const completedTitle = "선후배가 나눈 마음";
const groups = [
  {
    key: "waiting",
    title: "매칭 대기",
    dialogTitle: "매칭 대기 전체 보기",
    icon: Clock3,
    empty: "매칭을 기다리는 신청이 없습니다.",
  },
  {
    key: "completed",
    title: completedTitle,
    dialogTitle: completedTitle,
    icon: CircleCheck,
    empty: "아직 지원이 완료된 신청이 없습니다.",
  },
] as const;
type Group = (typeof groups)[number];
const props = defineProps<{
  lists?: Record<Group["key"], Entry[]>;
  canSponsor: boolean;
  member: SiteState;
  completedOnly?: boolean;
}>();
const visibleGroups = computed(() =>
  props.completedOnly
    ? groups.filter((group) => group.key === "completed")
    : groups,
);
const showCarpools = computed(
  () =>
    !props.completedOnly && !props.member.ended && props.member.publicCarpools,
);
const emit = defineEmits(["sponsor", "send", "dismiss"]);
const previewSize = 5;
const completedOpen = ref(!!props.completedOnly);
const dialog = ref<HTMLDialogElement>();
const scrollArea = ref<HTMLElement>();
const selected = ref<Group>();
const page = ref(1);
const pageSize = 10;
const rows = computed(() =>
  selected.value ? (props.lists?.[selected.value.key] ?? []) : [],
);
const pages = computed(() =>
  Math.max(1, Math.ceil(rows.value.length / pageSize)),
);
const offset = computed(() => (page.value - 1) * pageSize);
const pageNumbers = computed(() => {
  const count = Math.min(5, pages.value);
  const first = Math.max(1, Math.min(page.value - 2, pages.value - count + 1));
  return Array.from({ length: count }, (_, i) => first + i);
});

// 선택한 목록의 처음부터 전체 보기 창을 연다.
function showAll(group: Group) {
  selected.value = group;
  page.value = 1;
  dialog.value?.showModal();
}
defineExpose({
  showCompleted: () => showAll(groups[1]),
  closeList: () => dialog.value?.close(),
});

// 전체 보기 창을 닫고 신고 내용을 상위 화면으로 보낸다.
function report(payload: unknown) {
  dialog.value?.close();
  emit("send", "report", payload);
}
// The public summary can change while the last page is open.
watch(pages, (last) => {
  page.value = Math.min(page.value, last);
});
watch([page, selected], () => scrollArea.value?.scrollTo(0, 0), {
  flush: "post",
});
</script>

<template>
  <div
    class="home-lists"
    :class="{
      early: !lists,
      triple: lists && showCarpools,
      'completed-only': completedOnly,
    }"
  >
    <template v-for="group in visibleGroups" :key="group.key">
      <Carpool
        v-if="group.key === 'completed' && showCarpools"
        :key="actor + (member.role || '')"
        role="region"
        aria-labelledby="list-carpool"
        compact
        :guest="!member.role || actor === 'guest'"
        :public-posts="member.publicCarpools"
        :admin="member.role === 'admin'"
        :ended="!!member.ended"
        :deadline="member.deadline"
      />
      <div
        v-if="lists"
        role="region"
        :aria-labelledby="'list-' + group.key"
        :class="group.key"
      >
        <div class="between">
          <h3 :id="'list-' + group.key">
            <component :is="group.icon" :size="19" />{{ group.title }}
            <span class="list-count"
              >{{ lists[group.key].length.toLocaleString("ko-KR") }}건</span
            >
          </h3>
          <div class="list-actions">
            <button
              v-if="lists[group.key].length"
              class="view-all"
              :aria-label="
                group.key === 'completed'
                  ? group.dialogTitle + ' 전체 보기'
                  : group.dialogTitle
              "
              aria-haspopup="dialog"
              @click="showAll(group)"
            >
              전체 보기
            </button>
            <button
              v-if="
                group.key === 'waiting' && canSponsor && lists[group.key].length
              "
              class="sponsor"
              @click="$emit('sponsor')"
            >
              후원 게시판 <ArrowRight :size="16" />
            </button>
            <button
              v-if="group.key === 'completed'"
              class="toggle-completed"
              :aria-expanded="completedOpen"
              :aria-label="group.title + (completedOpen ? ' 접기' : ' 펼치기')"
              @click="completedOpen = !completedOpen"
            >
              <span>{{ completedOpen ? "접기" : "펼치기" }}</span>
              <ChevronUp v-if="completedOpen" :size="16" />
              <ChevronDown v-else :size="16" />
            </button>
          </div>
        </div>
        <template v-if="group.key === 'waiting' || completedOpen">
          <p v-if="!lists[group.key].length">{{ group.empty }}</p>
          <HomeEntries
            v-else
            :rows="lists[group.key].slice(0, previewSize)"
            :completed="group.key === 'completed'"
            :can-sponsor="canSponsor"
            :member="member"
            @report="report"
          />
        </template>
      </div>
    </template>

    <dialog
      ref="dialog"
      :class="{ paged: pages > 1 }"
      aria-labelledby="full-list-title"
      @close="
        selected = undefined;
        emit('dismiss');
      "
    >
      <div class="between">
        <!-- 창 설명에 먼저 초점을 두고, Tab으로 닫기 버튼에 접근한다. -->
        <h2 id="full-list-title" tabindex="-1" autofocus>{{ selected?.dialogTitle }}</h2>
        <span v-if="pages === 1 && rows.length" class="list-count"
          >{{ rows.length }}건</span
        >
        <button aria-label="전체 보기 닫기" @click="dialog?.close()">
          <X :size="21" />
        </button>
      </div>
      <div class="entries" ref="scrollArea" tabindex="0">
        <HomeEntries
          v-if="selected && rows.length"
          :key="selected.key"
          :rows="rows.slice(offset, offset + pageSize)"
          :completed="selected.key === 'completed'"
          :conversation="selected.key === 'completed'"
          :can-sponsor="canSponsor"
          :member="member"
          @report="report"
        />
        <p v-else-if="completedOnly && !lists">
          선후배가 나눈 마음의 공개 기간이 종료되었습니다.
        </p>
        <p v-else>{{ selected?.empty }}</p>
      </div>
      <div class="pagination" v-if="pages > 1">
        <div class="page-info">
          <small aria-live="polite" aria-atomic="true">
            총 {{ rows.length.toLocaleString("ko-KR") }}건 중
            <strong
              >{{ offset + 1 }}–{{
                Math.min(rows.length, offset + pageSize)
              }}건</strong
            >
          </small>
          <div class="page-jump">
            <select v-model.number="page" aria-label="페이지 선택">
              <option v-for="n in pages" :key="n" :value="n">
                {{ n }} / {{ pages }} 페이지
              </option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </div>
        </div>
        <div class="page-controls" role="group" aria-label="페이지 이동">
          <button
            class="step"
            :disabled="page === 1"
            aria-label="이전"
            @click="page--"
          >
            <ChevronLeft :size="20" /><span>이전</span>
          </button>
          <button
            v-for="n in pageNumbers"
            :key="n"
            class="page-number"
            :aria-label="n + '페이지'"
            :aria-current="page === n ? 'page' : undefined"
            @click="page = n"
          >
            {{ n }}
          </button>
          <button
            class="step"
            :disabled="page === pages"
            aria-label="다음"
            @click="page++"
          >
            <span>다음</span><ChevronRight :size="20" />
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped src="../styles/HomeLists.css"></style>
