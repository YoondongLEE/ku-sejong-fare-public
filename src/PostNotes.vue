<script setup lang="ts">
export type Post = { department?: string; cohort?: string; message?: string };
defineProps<{ student?: Post | null; sponsor?: Post | null }>();
</script>
<template>
  <div class="notes" v-if="student || sponsor?.message">
    <div v-if="student?.department" class="major">
      {{ student.department }}
      <span v-if="student.cohort" class="keep">· {{ student.cohort }}학번</span>
    </div>
    <div v-if="student?.message" class="quote">
      <b>후배의 한마디</b>{{ student.message }}
    </div>
    <div v-if="sponsor?.message" class="quote">
      <b>선배의 한마디</b>{{ sponsor.message }}
    </div>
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
