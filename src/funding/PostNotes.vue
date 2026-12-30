<!-- 작성자가 공개한 후원 정보와 응원 문구를 표시한다. -->
<script setup lang="ts">
export type Post = {
  name?: string;
  department?: string;
  cohort?: string;
  message?: string;
};
defineProps<{
  completed?: boolean;
  thanks?: string | null;
  student?: Post | null;
  sponsor?: Post | null;
}>();
</script>
<template>
  <div class="notes" v-if="student || sponsor?.message || completed || thanks">
    <div v-if="student?.department" class="major">
      {{ student.department }}
      <span v-if="student.cohort" class="keep">· {{ student.cohort }}학번</span>
    </div>
    <div v-if="student?.message" class="quote">
      <b>후배의 한마디</b>{{ student.message }}
    </div>
    <div v-if="completed" class="major">
      <template v-if="sponsor?.department && sponsor.cohort"
        >{{ sponsor.department }} {{ sponsor.cohort }}학번
        {{ sponsor.name ? sponsor.name + " " : "" }}선배님이
        후원했습니다.</template
      >
      <template v-else>익명의 선배님이 후원했습니다.</template>
    </div>
    <div v-if="sponsor?.message" class="quote">
      <b>선배의 한마디</b>{{ sponsor.message }}
    </div>
    <div v-if="thanks" class="quote"><b>후배의 감사 인사</b>{{ thanks }}</div>
  </div>
</template>
<style scoped>
.notes {
  display: grid;
  grid-column: 1/-1;
  gap: 10px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 15px;
  line-height: 1.6;
}
.major {
  font-weight: 650;
}
.quote {
  border-left: 2px solid var(--line);
  padding-left: 12px;
  font-weight: 450;
}
.quote b {
  display: block;
  font-size: 13px;
  margin-bottom: 2px;
}
</style>
