<!-- 본인 확인을 마친 경우에만 계정별 안내를 표시하고 닫을 때 입력값을 지운다. -->
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import ContactLink from "../shared/ContactLink.vue";

const props = defineProps<{ email: string }>();
const emit = defineEmits<{ close: [] }>();
const code = ref("");
const reason = ref("");
const loading = ref(false);
const sent = ref(false);
const ready = ref(false);
const feedback = ref("");
const wait = ref(0);
const heading = ref<HTMLElement>();
let timer: number | undefined;
let clearTimer: number | undefined;
const controller = new AbortController();

// 진행 중인 조회와 화면에 남은 값을 정리한다.
function close() {
  controller.abort();
  reason.value = code.value = "";
  emit("close");
}
onMounted(() => {
  heading.value?.focus();
  window.addEventListener("pagehide", close);
  void check("status");
});
onUnmounted(() => {
  controller.abort();
  clearInterval(timer);
  clearTimeout(clearTimer);
  window.removeEventListener("pagehide", close);
});

// 본인 확인 요청의 결과를 현재 창에만 반영한다.
async function check(action: "status" | "request" | "verify") {
  if (action !== "status" && !ready.value) return;
  if (loading.value || reason.value || (action === "request" && wait.value))
    return;
  loading.value = true;
  feedback.value = "";
  try {
    const res = await fetch("/api/account-notice", {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        email: action === "status" ? undefined : props.email,
        code: action === "verify" ? code.value : undefined,
      }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (controller.signal.aborted) return;
    if (action === "status") {
      ready.value = data.ready === true;
    } else if (action === "request" && data.accepted === true) {
      sent.value = true;
      code.value = "";
      wait.value = 60;
      timer = window.setInterval(() => {
        if (--wait.value <= 0) clearInterval(timer);
      }, 1000);
      feedback.value =
        "안내 대상인 경우 가입 이메일로 확인 코드를 보내드립니다. 스팸메일함도 확인해 주세요.";
    } else if (
      action === "verify" &&
      typeof data.reason === "string" &&
      data.reason
    ) {
      reason.value = data.reason;
      code.value = "";
      clearTimer = window.setTimeout(close, 120000);
      heading.value?.focus();
    } else if (action === "verify") {
      feedback.value =
        "코드가 일치하지 않거나 만료되었습니다. 가장 최근에 받은 코드를 확인해 주세요.";
      code.value = "";
    } else throw Error();
  } catch {
    feedback.value =
      "지금은 확인할 수 없습니다. 잠시 후 다시 시도하거나 운영자에게 문의해 주세요.";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <form @submit.prevent="check(sent ? 'verify' : 'request')">
    <section>
      <h2 ref="heading" tabindex="-1" aria-live="polite">
        {{ reason ? "서비스 이용이 정지되었습니다" : "로그인할 수 없습니다" }}
      </h2>
      <template v-if="reason">
        <p class="note" role="status">{{ reason }}</p>
        <p>소명 또는 이의 신청을 원하시면 운영자에게 문의해 주세요.</p>
        <small>개인정보 보호를 위해 2분 뒤 안내가 닫힙니다.</small>
      </template>
      <p v-else-if="!ready" role="status">
        {{
          loading
            ? "계정 안내를 확인하고 있습니다."
            : "계정 상태 확인이나 이의 신청은 운영자에게 문의해 주세요."
        }}
      </p>
      <template v-else>
        <p>
          가입 이메일로 본인 확인을 마치면 계정에 대한 안내를 볼 수 있습니다.
        </p>
        <p v-if="feedback" class="note" role="status">{{ feedback }}</p>
        <template v-if="sent">
          <label
            >확인 코드 8자리
            <input
              v-model.trim="code"
              inputmode="numeric"
              pattern="[0-9]{8}"
              maxlength="8"
              autocomplete="one-time-code"
              required
            />
          </label>
          <small>발송 후 10분 동안 한 번만 사용할 수 있습니다.</small>
          <button class="primary" :disabled="loading">안내 확인하기</button>
        </template>
        <button
          type="button"
          :class="{ primary: !sent }"
          :disabled="loading || wait > 0"
          @click="check('request')"
        >
          {{
            sent
              ? wait
                ? `다시 받기 (${wait}초)`
                : "코드 다시 받기"
              : "이메일로 확인 코드 받기"
          }}
        </button>
      </template>
      <ContactLink class="btn">운영자에게 문의하기</ContactLink>
      <button type="button" @click="close">로그인 화면으로 돌아가기</button>
    </section>
  </form>
</template>
