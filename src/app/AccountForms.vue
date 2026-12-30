<!-- 로그인·가입·메일 인증·관리자 추가 인증을 현재 세션에 연결한다. -->
<script setup lang="ts">
import { actor, demo, role } from "../api";
import RolePicker from "../account/RolePicker.vue";
import EmailVerificationGuide from "../account/EmailVerificationGuide.vue";
import AccountNotice from "../account/AccountNotice.vue";
import type { Session } from "./useSession";
import type { Navigation } from "./useNavigation";
import type { useActions } from "./useActions";
const props = defineProps<{
  session: Session;
  navigation: Navigation;
  send: ReturnType<typeof useActions>["send"];
}>();
const { page, loginLink, withRequest, adminLogin, toBoard } = props.navigation;
const {
  noticeEmail,
  email,
  password,
  emailInUse,
  privacyAgreed,
  signupMinLength,
  auth,
  factorInput,
  unlock,
} = props.session;
</script>
<template>
  <AccountNotice
    v-if="page === 'login' && noticeEmail"
    :key="noticeEmail"
    :email="noticeEmail"
    @close="noticeEmail = ''"
  />
  <form
    v-else-if="['signup', 'login', 'enroll'].includes(page)"
    @submit.prevent="
      page === 'enroll'
        ? send(
            'join',
            { role },
            toBoard
              ? '/carpool'
              : role === 'alumni'
                ? withRequest('/fare')
                : '/verify',
          )
        : auth(page)
    "
  >
    <section>
      <h2 v-if="adminLogin">관리자 로그인</h2>
      <h2 v-else-if="page !== 'login'">참여 유형 선택</h2>
      <p v-if="demo">
        가상 시연 · 가상 이메일과 비밀번호만 사용합니다. 기존 계정은 상단에서
        역할을 선택하면 됩니다.
      </p>
      <RolePicker v-if="page !== 'login'" v-model="role" />
      <template v-if="page !== 'enroll'"
        ><label
          >이메일<input required type="email" v-model.trim="email" /></label
        ><label
          >사이트 전용 비밀번호{{
            page === "signup" ? ` (${signupMinLength}자 이상)` : ""
          }}<input
            required
            type="password"
            :minlength="page === 'signup' ? signupMinLength : undefined"
            v-model="password" /></label
      ></template>
      <label v-if="page === 'signup'" class="agree">
        <input type="checkbox" required v-model="privacyAgreed" />
        <span
          >가입과 이메일 인증을 위한
          <RouterLink to="/privacy" target="_blank" rel="noopener"
            >개인정보 처리 안내</RouterLink
          >를 확인하고 수집·이용에 동의합니다.</span
        >
      </label>
      <template v-if="page === 'signup' && emailInUse">
        <p role="alert" class="note">
          <strong>이미 가입된 이메일입니다.</strong><br />
          기존 계정으로 로그인해 주세요. 비밀번호가 기억나지 않으면 로그인
          화면에서 재설정할 수 있습니다.
        </p>
        <RouterLink class="btn primary" :to="loginLink">
          로그인하기
        </RouterLink>
      </template>
      <button v-else class="primary">
        {{
          page === "login"
            ? "로그인"
            : page === "signup"
              ? "가입하고 이메일 인증"
              : toBoard
                ? "카풀 모집으로"
                : role === "alumni"
                  ? "후원 화면으로"
                  : "학적 인증하기"
        }}
      </button>
      <button v-if="page === 'login'" type="button" @click="auth('reset')">
        비밀번호 재설정
      </button>
      <RouterLink
        v-else-if="page === 'signup' && !emailInUse"
        class="btn"
        :to="loginLink"
        >이미 가입했다면 로그인</RouterLink
      >
    </section>
  </form>
  <section v-else-if="page === 'verify-email'">
    <EmailVerificationGuide />
    <p v-if="actor !== 'guest' && !demo">
      계정이 생성되었습니다. 스팸메일함에도 없다면 ‘인증 메일 재발송’을 눌러
      주세요.
    </p>
    <RouterLink v-if="actor === 'guest'" class="btn primary" :to="loginLink"
      >다시 로그인</RouterLink
    ><template v-else
      ><button class="primary" @click="auth('refresh')">
        {{ demo ? "가상 인증 완료" : "인증 확인" }}</button
      ><button @click="auth('resend')">인증 메일 재발송</button></template
    >
  </section>
  <section v-else-if="page === 'factor'">
    <form @submit.prevent="unlock">
      <label
        >관리자 추가 인증<input
          type="password"
          autocomplete="off"
          required
          v-model="factorInput"
      /></label>
      <p>
        대시보드 오른쪽 위의 새로고침 버튼을 누르면 목록만 갱신됩니다.
        브라우저를 새로고침하면 추가 인증이 필요합니다.
      </p>
      <button class="primary">인증</button>
    </form>
  </section>
</template>
