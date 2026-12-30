<!-- 가입 유형을 선택하고 해당 유형에 필요한 가입 조건을 안내한다. -->
<script setup lang="ts">
const role = defineModel<string>({ required: true });
</script>
<template>
  <div class="pair">
    <button
      type="button"
      v-for="r in ['student', 'alumni']"
      :key="r"
      :aria-pressed="role === r"
      @click="role = r"
      :class="{ primary: role === r }"
    >
      {{ r === "student" ? "재학생" : "졸업생" }}
    </button>
  </div>
  <p>
    {{
      role === "student"
        ? "고려대학교 재학생은 @korea.ac.kr 이메일로 가입합니다."
        : "졸업생은 개인 이메일을 확인하면 별도 증빙 없이 후원할 수 있습니다."
    }}
  </p>
  <p v-if="role === 'student'">
    학부생만 신청할 수 있습니다. 휴학생, 수료생, 초과학기생, 졸업유예생도
    ‘재학생’을 선택합니다.
  </p>
</template>
