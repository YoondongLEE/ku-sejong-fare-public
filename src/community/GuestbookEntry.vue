<!-- 한 후원자의 공개 정보와 여러 메시지를 책의 한 칸에 배치한다. -->
<script setup lang="ts">
import { computed } from "vue";
import type { BookEntry } from "./guestbookPages";
const props = defineProps<{ entry: BookEntry; showCount: boolean }>();
const post = computed(() => props.entry.post);
</script>
<template>
  <li :value="entry.number">
    <div class="signature">
      <span class="serial" aria-hidden="true">{{
        String(entry.number).padStart(3, "0")
      }}</span>
      <b v-if="entry.offset" class="continued"
        >{{ post.name ? post.name + " 선배님" : "응원 메시지" }} · 이어서</b
      >
      <b v-else-if="post.name">{{ post.name }} 선배님</b>
      <b v-else-if="!post.department || !post.cohort">익명의 선배님</b>
      <span
        v-if="!entry.offset && post.department && post.cohort"
        :class="{ unnamed: !post.name }"
        >{{ post.department }}
        <span class="keep"
          >{{ post.cohort }}학번<template v-if="!post.name">
            선배님</template
          ></span
        ></span
      >
      <span v-if="showCount && !entry.offset" class="frequency"
        >총 {{ post.count.toLocaleString("ko-KR") }}회 후원</span
      >
    </div>
    <div
      v-if="entry.messages.length"
      class="messages"
      :class="{ multiple: post.messages.length > 1 }"
    >
      <p v-for="(message, j) in entry.messages" :key="j" class="hand">
        {{ message }}
      </p>
    </div>
  </li>
</template>
<style scoped>
li {
  min-height: 56px;
  flex: 1 0 auto;
  border-top: 1px dashed transparent;
  display: flex;
  justify-content: center;
  flex-direction: column;
  gap: 2px;
  padding-block: 6px;
  position: relative;
}
li + li {
  border-top: 1px dashed #d8cab1;
}
li:first-child .signature {
  padding-right: 24px;
}
.signature {
  overflow-wrap: anywhere;
  display: flex;
  align-items: baseline;
  gap: 5px 11px;
  flex-wrap: wrap;
  color: #796d60;
  font-size: 12px;
  line-height: 1.5;
  font-weight: 500;
}
.signature b,
.unnamed {
  font: 800 14px/1.5 var(--serif);
  letter-spacing: -0.048em;
  color: var(--ku);
}
.serial {
  color: #9c7741;
  font:
    italic 12px/1.3 Georgia,
    serif;
  letter-spacing: 0.03em;
  min-width: 24px;
}
.frequency {
  flex-shrink: 0;
  color: var(--ku);
  padding: 1px 7px;
  border-radius: 5px;
  background: #8200200d;
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.025em;
  white-space: nowrap;
}
.messages {
  margin-left: 35px;
  display: grid;
  gap: 2px;
}
.multiple .hand {
  position: relative;
  padding-left: 11px;
}
.multiple .hand::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0.47em;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #b79155;
}
.hand {
  font:
    400 20px/1.15 "Nanum Pen Script",
    var(--serif);
  white-space: pre-line;
  color: #2b2826;
  letter-spacing: -0.018em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
@media (max-width: 900px) {
  li {
    min-height: 43px;
    padding-block: 5px;
  }
  li:first-child .signature {
    padding-right: 0;
  }
  .messages:has(.hand:nth-child(3)) {
    flex-grow: 1;
    align-content: space-evenly;
  }
  .signature {
    gap: 2px 6px;
    padding-left: 29px;
  }
  .frequency {
    font-size: 11px;
    padding: 1px 5px;
  }
  .serial {
    position: absolute;
    left: 0;
    margin-top: 3px;
  }
  .hand {
    font-size: 19px;
  }
  .messages {
    margin-left: 29px;
  }
}
@media (max-width: 365px) {
  .signature:has(.frequency) > span:not(.serial, .frequency, .unnamed) {
    order: 1;
    flex-basis: 100%;
  }
}
</style>
