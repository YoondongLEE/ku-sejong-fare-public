<script setup lang="ts">
import { computed, ref } from "vue";
import { api } from "../../../src/api";
export type TaxiInvite = {
  taxiCode: string;
  direction: string;
  trip: {
    route: string;
    method: "택시";
    paidAt: string;
    passengers: number;
    won: number;
  };
  share: number;
};
const invitation = defineModel<TaxiInvite | null>({ required: true });
const raw = ref("");
const code = computed(() => raw.value.replace(/[\s-]/g, "").toUpperCase());
const loading = ref(false);
const error = ref("");
async function lookup() {
  if (loading.value || !/^[0-9A-F]{12}$/.test(code.value)) return;
  loading.value = true;
  error.value = "";
  try {
    const result = await api("taxiPreview", { taxiCode: code.value });
    if (!result.trip) {
      error.value =
        "참여할 수 없습니다. 코드와 남은 자리, 기존 참여 여부를 확인해 주세요.";
      return;
    }
    invitation.value = { ...result, taxiCode: code.value };
  } catch (e) {
    error.value = e instanceof Error ? e.message : "코드를 다시 확인해 주세요.";
  } finally {
    loading.value = false;
  }
}
</script>
<template>
  <section>
    <div class="between">
      <h2>택시 동승 참여</h2>
      <button type="button" v-if="invitation" @click="invitation = null">
        코드 변경
      </button>
    </div>
    <template v-if="!invitation">
      <p>
        택시비를 결제한 학우에게 받은 코드를 입력하세요. 본인 몫만 신청하며
        영수증은 다시 올리지 않아도 됩니다.
      </p>
      <label
        >동승 참여 코드
        <input
          v-model="raw"
          :disabled="loading"
          maxlength="18"
          placeholder="예) 12AB-34CD-56EF"
          autocapitalize="characters"
          spellcheck="false"
          @input="error = ''"
          @keydown.enter.prevent="lookup"
        />
      </label>
      <button
        type="button"
        class="primary"
        :disabled="loading || !/^[0-9A-F]{12}$/.test(code)"
        @click="lookup"
      >
        {{ loading ? "확인 중…" : "코드 확인" }}
      </button>
      <p role="alert" v-if="error">{{ error }}</p>
    </template>
    <template v-else>
      <p>
        {{ invitation.direction }} · {{ invitation.trip.paidAt.slice(0, 10) }} ·
        택시 {{ invitation.trip.passengers }}명
      </p>
      <b>{{ invitation.trip.route }}</b>
      <div class="between">
        전체 택시비 <b>{{ invitation.trip.won.toLocaleString("ko-KR") }}원</b>
      </div>
      <div class="between">
        내 신청 금액
        <strong>{{ invitation.share.toLocaleString("ko-KR") }}원</strong>
      </div>
      <p>
        같이 탑승한 내역이 맞는지 확인하세요. 아래에 본인의 현장 사진과 수령
        계좌를 입력하고 신청을 마쳐야 자리가 확정됩니다.
      </p>
    </template>
  </section>
</template>
<style scoped>
section > .primary {
  width: 100%;
}
[role="alert"] {
  color: var(--ku);
}
strong {
  font-size: 1.35rem;
}
</style>
