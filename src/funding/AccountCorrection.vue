<!-- 계좌 수정 요청과 신청자의 재등록을 구분하고 최신 동의 상태를 함께 제출한다. -->
<script setup lang="ts">
import DisputeConsent from "../requests/DisputeConsent.vue";
import { accountFixReasons as reasons } from "./accountFixReasons";
import { ref, watch } from "vue";
import { demo } from "../api";
const props = defineProps<{
  row: {
    id: number;
    rid?: string;
    accountVersion: number;
    fixReason?: string;
    cancelVersion?: string;
  };
  student: boolean;
  sharing: boolean;
}>();
const emit = defineEmits(["send"]);
const editing = ref(false);
const disputeConsent = ref(false);
const confirmed = ref(false);
const reason = ref("");
const bank = ref(demo ? "예시은행" : "");
const number = ref(demo ? "0007654321" : "");
const holder = ref(demo ? "김가상" : "");
watch([bank, number, holder], () => {
  confirmed.value = false;
  disputeConsent.value = false;
});

// 입력 검사를 통과한 값과 현재 동의 상태를 묶어 상위 화면으로 보낸다.
function submit() {
  const { id, rid, accountVersion, cancelVersion, fixReason } = props.row;
  if (!confirmed.value || !props.sharing) return;
  if (props.student) {
    if (
      !disputeConsent.value ||
      !bank.value ||
      !holder.value ||
      !/^\d{6,20}$/.test(number.value)
    )
      return;
    if (
      !confirm(
        `수령 계좌를 변경할까요?\n\n${bank.value} · ${number.value} · ${holder.value}\n\n${fixReason ? "기존 후원자에게 수정 완료 알림이 표시됩니다." : "변경한 계좌로 후원을 받습니다."}`,
      )
    )
      return;
    emit("send", "changeAccount", {
      id,
      rid,
      created: cancelVersion,
      accountVersion,
      accountConsent: "matched-account-v1",
      disputeConsent: "dispute-account-v2",
      account: { bank: bank.value, number: number.value, holder: holder.value },
    });
  } else if (!fixReason && reason.value) {
    emit("send", "requestAccountFix", {
      id,
      rid,
      accountVersion,
      reason: reason.value,
      unpaid: true,
    });
  }
}
</script>
<template>
  <div class="correction">
    <div v-if="row.fixReason" class="note" role="status">
      <strong>{{
        student
          ? "후원자가 계좌 수정을 요청했습니다."
          : "신청자에게 계좌 수정을 요청했습니다."
      }}</strong>
      <p>사유 · {{ reasons[row.fixReason] }}</p>
      <p>
        {{
          student
            ? "기존 매칭과 증빙은 그대로 유지됩니다. 본인 명의의 계좌를 다시 입력해 주세요."
            : "기존 예약이 유지됩니다. 이전 계좌로 송금하지 마세요. 수정 완료 후 여기서 새 계좌를 확인해 주세요."
        }}
      </p>
    </div>
    <template v-if="student || !row.fixReason">
      <p v-if="!sharing">계좌 열람과 수정이 일시 중지되었습니다.</p>
      <button
        v-else-if="!editing"
        :class="{ primary: student && row.fixReason }"
        @click="editing = true"
      >
        {{ student ? "계좌 정보 수정하기" : "계좌 수정 요청" }}
      </button>
      <form v-else autocomplete="off" @submit.prevent="submit">
        <template v-if="student">
          <h3>본인 명의 수령 계좌</h3>
          <label
            >은행<input
              required
              v-model.trim="bank"
              maxlength="30"
              :readonly="demo"
          /></label>
          <label
            >계좌번호<input
              required
              v-model="number"
              inputmode="numeric"
              pattern="[0-9]{6,20}"
              maxlength="20"
              placeholder="숫자만 입력"
              :readonly="demo"
          /></label>
          <label
            >예금주<input
              required
              v-model.trim="holder"
              maxlength="30"
              :readonly="demo"
          /></label>
          <small
            >기존 계좌와 신고용 사본은 삭제됩니다. 새 계좌도 신고용 보관에 다시
            동의해야 합니다. 이미 입금받았거나 이체 여부가 불확실하면 수정하지
            말고 문의해 주세요.</small
          >
          <label class="agree"
            ><input type="checkbox" v-model="confirmed" required />매칭된
            후원자에게 수정한 계좌 정보를 제공하는 데 동의합니다.</label
          >
          <DisputeConsent v-model="disputeConsent" />
        </template>
        <template v-else>
          <label
            >수정 요청 사유<select v-model="reason" required>
              <option value="" disabled>사유를 선택하세요</option>
              <option v-for="(label, key) in reasons" :key="key" :value="key">
                {{ label }}
              </option>
            </select></label
          >
          <small v-if="!demo"
            >신청자에게 사이트와 가입 이메일로 알립니다.</small
          >
          <small
            >신청자가 수정할 때까지 계좌 열람과 송금 완료 표시가 중단됩니다.
            이미 이체했거나 이체 여부가 불확실하면 요청하지 마세요.</small
          >
          <label class="agree"
            ><input type="checkbox" v-model="confirmed" required />아직 송금하지
            않았으며 기존 계좌로 송금하지 않겠습니다.</label
          >
        </template>
        <button
          class="primary"
          :disabled="
            !confirmed ||
            (student
              ? !disputeConsent ||
                !bank ||
                !holder ||
                !/^\d{6,20}$/.test(number)
              : !reason)
          "
        >
          {{ student ? "계좌 수정 저장" : "수정 요청 보내기" }}
        </button>
        <button
          type="button"
          @click="
            editing = false;
            confirmed = false;
            disputeConsent = false;
            reason = '';
            if (!demo) {
              bank = number = holder = '';
            }
          "
        >
          닫기
        </button>
      </form>
    </template>
  </div>
</template>
<style scoped>
.correction,
form {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.correction button:not(.primary) {
  color: var(--ku);
  border-color: var(--ku);
}
form {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
</style>
