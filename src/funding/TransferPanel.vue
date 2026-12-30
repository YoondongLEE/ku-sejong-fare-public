<!-- 계좌 열람 여부와 예약 상태에 따라 후원자가 할 수 있는 다음 작업을 보여 준다. -->
<script setup lang="ts">
import type { FareRecord, OpenedAccount } from "../models";
import { requestNumber } from "../shared/requestNumber";
import TransferAmount from "./TransferAmount.vue";
import ConfirmTransfer from "./ConfirmTransfer.vue";
import { demo } from "../api";

defineProps<{
  r: FareRecord;
  opened?: OpenedAccount | null;
  sharing: boolean;
}>();
const emit = defineEmits<{
  action: [op: "reveal" | "sent", row: FareRecord];
}>();
</script>
<template>
  <div class="stack transfer">
    <div
      class="note"
      v-if="
        opened?.id === r.id && opened.rid === r.rid && opened.account && sharing
      "
    >
      {{ opened.account }}
    </div>
    <button v-else :disabled="!sharing" @click="emit('action', 'reveal', r)">
      {{ r.corrected ? "수정된 계좌 확인하기" : "계좌 다시 확인" }}
    </button>
    <TransferAmount :amount="r.amount" />
    <p>
      {{
        demo
          ? "가상 시연입니다. 실제 송금 금지."
          : "은행 앱에서 기존 이체 내역을 먼저 확인합니다. 중복 송금에 주의하시기 바랍니다."
      }}
    </p>
    <p
      v-if="r.corrected && !(opened?.rid === r.rid && opened?.revealKey)"
      class="note"
    >
      기존 계좌로 송금하지 마세요. 수정된 계좌를 먼저 확인해 주세요.
    </p>
    <ConfirmTransfer
      v-else
      :key="[r.rid, r.amount, r.accountVersion].join(':')"
      :amount="r.amount"
      :label="requestNumber(r.id) + ' · ' + r.direction"
      @confirm="emit('action', 'sent', r)"
    />
  </div>
</template>
