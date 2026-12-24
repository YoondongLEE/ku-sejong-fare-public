<script setup lang="ts">
import RefundTerms from "./RefundTerms.vue";
import ContactLink from "./ContactLink.vue";
import { computed, ref, onUnmounted } from "vue";
import { displayTime } from "./deadlines";
import { demo } from "./api";
const props = defineProps<{ m: any; view: string; opened: any }>();
const emit = defineEmits(["send"]);
const names: Record<string, string> = {
  REVIEW: "심사 대기",
  UNMATCHED: "미매칭 종료",
  OPEN: "매칭 대기",
  RESERVED: "예약 중",
  REVEALED: "계좌 열람 완료",
  SENT: "송금 표시 완료",
  RECEIVED: "수령 완료",
  DISPUTED: "신고 검토 중",
  NEEDS_CHANGES: "보완 필요",
};
const student = computed(() => props.m.role === "student");
const active = computed(() =>
  props.m.rows.find((x: any) => x.rid && x.status !== "RECEIVED"),
);
const now = ref(Date.now());
const timer = setInterval(() => (now.value = Date.now()), 1000);
onUnmounted(() => clearInterval(timer));
function remaining(date: string) {
  const s = Math.max(0, Math.ceil((Date.parse(date) - now.value) / 1000));
  return s
    ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")
    : "만료 · 새로고침";
}
const selected = ref<number>();
const agreedVersion = ref("");
function selectOffer(id?: number) {
  agreedVersion.value = "";
  selected.value = id;
}
function reserve(r: any) {
  if (
    r.id !== selected.value ||
    !agreedVersion.value ||
    agreedVersion.value !== props.m.refundTerms?.version ||
    !props.m.booking ||
    active.value
  )
    return;
  if (!confirm("#" + r.id + " 신청을 15분 동안 예약하시겠습니까?")) return;
  emit(
    "send",
    "reserve",
    { id: r.id, termsAccepted: true, termsVersion: agreedVersion.value },
    "/sponsorships",
  );
  selectOffer();
}
function act(op: string, r: any, msg?: string) {
  if (msg && !confirm(msg)) return;
  emit("send", op, { id: r.id, rid: r.rid }, "");
}
</script>
<template>
  <div class="stack">
    <template v-if="view === 'fare'">
      <p class="note">
        <template v-if="m.booking"
          >한 번에 한 건만 예약할 수 있습니다. 학생이 동의하면 예약 시점부터
          15분 안에 계좌를 확인합니다.</template
        >
        <template v-else-if="m.ended">후원 예약이 마감되었습니다.</template>
        <template v-else-if="m.starts && Date.parse(m.starts) > Date.now()"
          >후원 예약은 {{ displayTime(m.starts) }}부터 가능합니다.</template
        >
        <template v-else>현재 후원 예약을 받지 않습니다.</template>
      </p>
      <RouterLink class="btn primary" to="/sponsorships">{{
        active ? "진행 중인 후원 확인" : "내 후원 내역"
      }}</RouterLink>
    </template>
    <RouterLink
      v-else-if="student"
      class="btn primary"
      :to="m.attendance === 'APPROVED' ? '/request' : '/attendance'"
      >{{
        m.attendance === "APPROVED" ? "교통비 신청" : "현장 인증 확인"
      }}</RouterLink
    >
    <RouterLink v-else class="btn primary" to="/fare"
      >후원 목록 보기</RouterLink
    >
    <p v-if="!m.rows.length && (view !== 'fare' || m.booking)" class="note">
      아직 표시할 내역이 없습니다.
    </p>
    <section v-for="r in m.rows" :key="r.id">
      <div class="between">
        <b>#{{ String(r.id).padStart(3, "0") }} · {{ r.direction }}</b
        ><strong>{{ names[r.status] }}</strong>
      </div>
      <div class="between">
        <p>{{ r.methods }}</p>
        <h2>{{ r.amount.toLocaleString() }}원</h2>
      </div>
      <RouterLink v-if="r.status === 'RECEIVED'" class="btn" to="/help"
        >취소·환불 신고 안내</RouterLink
      >
      <p v-if="r.reason">{{ r.reason }}</p>
      <template v-if="view === 'fare' && r.status === 'OPEN'">
        <button
          v-if="selected !== r.id"
          :disabled="!!active || !m.booking"
          @click="selectOffer(r.id)"
        >
          후원 조건 확인하기
        </button>
        <template v-else>
          <RefundTerms
            party="alumni"
            :terms="m.refundTerms"
            v-model="agreedVersion"
          />
          <div class="pair">
            <button @click="selectOffer()">닫기</button>
            <button
              class="primary"
              :disabled="
                !!active ||
                !m.booking ||
                !agreedVersion ||
                agreedVersion !== m.refundTerms?.version
              "
              @click="reserve(r)"
            >
              후원 예약하기
            </button>
          </div>
        </template>
      </template>
      <RouterLink class="btn" v-if="r.status === 'NEEDS_CHANGES'" to="/request"
        >보완하기</RouterLink
      >
      <template v-if="r.status === 'RESERVED'">
        <b>예약 {{ r.alias }} · {{ remaining(r.expires) }}</b>
        <p v-if="student">
          이 후원자 한 명에게 송금에 필요한 예금주, 은행, 계좌번호를 제공합니다.
          후원자는 이체 후 정보를 즉시 삭제해야 합니다.
        </p>
        <p v-if="student">
          거절하면 예약이 취소됩니다. 후원자가 계좌를 열기 전까지 동의를 철회할
          수 있습니다.
        </p>
        <button
          class="primary"
          v-if="student && !r.consent"
          @click="act('consent', r)"
        >
          이 동문에게 계좌 제공 동의
        </button>
        <button
          class="primary"
          v-else-if="!student && r.consent"
          :disabled="!m.sharing"
          @click="
            act(
              'reveal',
              r,
              '열람 후에는 예약을 취소할 수 없습니다. 이체 후 계좌 정보를 즉시 폐기하시기 바랍니다.',
            )
          "
        >
          계좌 확인하기
        </button>
        <p v-else>
          {{ r.consent ? "동의 완료 · 열람 대기" : "학생 동의 대기 중" }}
        </p>
        <button @click="act('cancel', r)">
          {{ student ? (r.consent ? "동의 철회" : "예약 거절") : "예약 취소" }}
        </button>
      </template>
      <template v-if="r.status === 'REVEALED' && !student">
        <div v-if="opened?.id === r.id && m.sharing" class="note">
          {{ opened.account }}
        </div>
        <button v-else :disabled="!m.sharing" @click="act('reveal', r)">
          계좌 다시 확인
        </button>
        <p>
          {{
            demo
              ? "가상 시연입니다. 실제 송금 금지."
              : "은행 앱에서 기존 이체 내역을 먼저 확인합니다. 중복 송금에 주의하시기 바랍니다."
          }}
        </p>
        <button
          class="primary"
          @click="
            act(
              'sent',
              r,
              '송금 완료를 표시하면 계좌를 다시 볼 수 없습니다. 계속하시겠습니까?',
            )
          "
        >
          송금 완료 표시
        </button>
      </template>
      <button
        v-if="student && ['REVEALED', 'SENT', 'DISPUTED'].includes(r.status)"
        class="primary"
        @click="
          act(
            'receive',
            r,
            '은행 앱에서 전액 입금을 확인하셨습니까? 확인 후 되돌릴 수 없습니다.',
          )
        "
      >
        수령 확인
      </button>
      <button
        v-if="['REVEALED', 'SENT'].includes(r.status)"
        @click="
          act(
            'dispute',
            r,
            '미입금 또는 이체 오류로 신고하고 매칭을 잠그시겠습니까?',
          )
        "
      >
        미입금·오류 신고
      </button>
      <p v-if="r.status === 'DISPUTED'">
        재배정이 중단되었습니다.
        <ContactLink :contact="m.contact" v-if="!demo" /><RouterLink
          v-else
          to="/help"
          >신고 안내</RouterLink
        >
      </p>
    </section>
  </div>
</template>
