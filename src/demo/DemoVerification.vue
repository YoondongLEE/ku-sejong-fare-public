<!-- 역할별 학적 심사 과정을 실제 회원 정보 없이 시연한다. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import RolePicker from "../account/RolePicker.vue";
import EmailVerificationGuide from "../account/EmailVerificationGuide.vue";
import Submit from "../requests/Submit.vue";

defineEmits<{ continue: [id: string] }>();
const route = useRoute();
const router = useRouter();
const studentSteps = [
  ["signup", "회원가입"],
  ["email", "이메일 인증"],
  ["form", "증빙 제출"],
  ["review", "심사 대기"],
  ["changes", "보완"],
  ["done", "인증 완료"],
];
const role = computed({
  get: () => (route.query.role === "alumni" ? "alumni" : "student"),
  set: (value: string) => go(stage.value, value),
});
const student = computed(() => role.value === "student");
const steps = computed(() =>
  student.value
    ? studentSteps
    : [
        ["signup", "회원가입"],
        ["email", "이메일 인증"],
        ["done", "가입 완료"],
      ],
);
const stage = computed(() =>
  route.query.step === "role"
    ? "signup"
    : (steps.value.find(([key]) => key === route.query.step)?.[0] ??
      (student.value ? "form" : "signup")),
);

// 선택한 체험 역할에 맞춰 인증 화면을 연다.
function go(step: string, type: string = role.value) {
  router.replace({ path: route.path, query: { role: type, step } });
}
const resent = ref(false);
const member = computed(() => ({
  demoPreview: true,
  role: role.value,
  rows: [],
  certificateUploadVersion: 2,
}));
</script>

<template>
  <div class="stack">
    <aside class="preview-panel" aria-label="인증 화면 선택">
      <div class="between">
        <strong>데모 · 인증 과정</strong>
        <button @click="go('signup')">처음부터</button>
      </div>
      <div class="pair" v-if="stage !== 'signup' && stage !== 'email'">
        <button
          v-for="(name, key) in { student: '재학생', alumni: '졸업생' }"
          :key="key"
          :aria-pressed="role === key"
          :class="{ primary: role === key }"
          @click="role = key"
        >
          {{ name }}
        </button>
      </div>
      <div class="steps">
        <button
          v-for="[key, name] in steps"
          :key="key"
          :aria-current="stage === key ? 'step' : undefined"
          @click="go(key)"
        >
          {{ name }}
        </button>
      </div>
      <p>가상 정보만 사용하세요. 입력한 정보와 사진은 전송되지 않습니다.</p>
    </aside>
    <form
      v-if="stage === 'signup'"
      autocomplete="off"
      @submit.prevent="
        resent = false;
        go('email');
      "
    >
      <section>
        <h2>참여 유형 선택</h2>
        <RolePicker v-model="role" />
        <label
          >이메일<input
            readonly
            :value="student ? 'demo@korea.ac.kr' : 'demo@example.org'"
        /></label>
        <label
          >사이트 전용 비밀번호 (15자 이상)<input
            readonly
            value="••••••••••••••••"
        /></label>
        <label class="agree">
          <input type="checkbox" required />
          <span
            >가입과 이메일 인증을 위한
            <RouterLink to="/privacy" target="_blank" rel="noopener"
              >개인정보 처리 안내</RouterLink
            >를 확인하고 수집·이용에 동의합니다.</span
          >
        </label>
        <button class="primary">가입하고 이메일 인증</button>
      </section>
    </form>
    <section v-else-if="stage === 'email'">
      <h2>이메일 인증</h2>
      <EmailVerificationGuide />
      <p class="note" role="status">
        {{
          resent
            ? "재발송을 체험했습니다."
            : "데모에서는 실제 메일을 보내지 않습니다."
        }}
        {{
          student
            ? "‘인증 확인’을 누르면 학적 증빙 제출로 이동합니다."
            : "‘인증 확인’을 누르면 졸업생 가입이 완료됩니다."
        }}
      </p>
      <button class="primary" @click="go(student ? 'form' : 'done')">
        인증 확인
      </button>
      <button @click="resent = true">인증 메일 재발송</button>
    </section>
    <section v-else-if="stage === 'review'">
      <h2>심사 대기 중</h2>
      <p>
        심사 결과는 이 화면에서 확인할 수 있습니다. 보완 요청을 받으면 다시
        제출합니다.
      </p>
      <div class="pair">
        <button @click="go('changes')">보완 요청 보기</button>
        <button class="primary" @click="go('done')">승인 결과 보기</button>
      </div>
    </section>
    <section v-else-if="stage === 'done'">
      <h2>{{ student ? "인증 완료" : "가입 완료" }}</h2>
      <p>
        {{
          student
            ? "‘학생 A’로 전환해 교통비 신청 화면을 엽니다."
            : "‘동문 A’로 전환해 후원 화면을 엽니다."
        }}
      </p>
      <button class="primary" @click="$emit('continue', student ? 's1' : 'd1')">
        계속하기
      </button>
    </section>
    <template v-else>
      <p class="note" v-if="stage === 'changes'">
        보완 요청 · 이름과 소속이 모두 보이는 사진이 필요합니다.<br />
        보완한 내용이 보이도록 새로 캡처해 제출합니다. 이전과 같은 파일은
        중복으로 처리될 수 있습니다.
      </p>
      <Submit
        :key="role + stage"
        view="verify"
        :m="member"
        @send="go('review')"
      />
    </template>
  </div>
</template>
<style scoped>
.preview-panel {
  display: grid;
  gap: 10px;
  border: 1px dashed var(--control-line);
  padding: 12px 16px;
}
.between button,
.steps button {
  background: transparent;
  border: 0;
  border-radius: 0;
  font-size: 13px;
  min-height: 34px;
  padding: 0;
}
.between button {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.steps {
  display: flex;
  justify-content: space-between;
  gap: 4px;
  border-bottom: 1px solid var(--line);
}
.steps button {
  border-bottom: 2px solid transparent;
  min-height: 40px;
}
.steps button[aria-current] {
  color: var(--ku);
  border-color: currentColor;
}
p {
  text-wrap: pretty;
}
@media (max-width: 420px) {
  .preview-panel {
    padding: 10px;
  }
  .steps button {
    font-size: 12px;
  }
}
@media (max-width: 360px) {
  .steps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
