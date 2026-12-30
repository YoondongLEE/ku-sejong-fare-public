<!-- 가상 신청자와 후원자를 전환하며 계좌 수정 과정을 재현한다. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import TransferAmount from "../funding/TransferAmount.vue";
import ConfirmTransfer from "../funding/ConfirmTransfer.vue";
import { ArrowRight, Check, RotateCcw, Bell, Landmark } from "lucide-vue-next";

// A single isolated rehearsal. No login, real account data, or API mutations.
const labels = {
  draft: "신청 전",
  open: "매칭 대기",
  reserved: "후원 예약",
  revealed: "계좌 열람 완료",
  waiting: "계좌 수정 대기",
  updated: "계좌 수정 완료",
  paid: "지원 완료",
};
type Stage = keyof typeof labels;
const reasons = [
  "계좌번호 오류",
  "은행명 오류",
  "예금주 불일치",
  "계좌 정보가 보이지 않음",
];
const original = () => ({
  bank: "가상은행",
  number: "0001234567",
  holder: "김가상",
});
const stage = ref<Stage>("revealed");
const student = ref(false);
const account = ref(original());
const draft = ref(original());
const reason = ref("");
const revised = ref(false);
const unpaid = ref(false);
const panel = ref<"edit" | "review" | "reason" | null>(null);
const amount = 13000;
const steps = ["신청", "매칭", "계좌 확인", "지원 완료"];
const step = computed(
  () =>
    ({
      draft: 0,
      open: 1,
      reserved: 2,
      revealed: 2,
      waiting: 2,
      updated: 2,
      paid: 3,
    })[stage.value],
);
const canEdit = computed(
  () => student.value && ["draft", "open", "waiting"].includes(stage.value),
);
const valid = computed(
  () =>
    draft.value.bank.trim() &&
    draft.value.holder.trim() &&
    /^\d{6,20}$/.test(draft.value.number),
);
const changed = computed(() =>
  (["bank", "number", "holder"] as const).some(
    (key) => draft.value[key] !== account.value[key],
  ),
);

// 같은 사례를 다른 참여자 입장에서 이어서 확인한다.
function switchRole(asStudent: boolean) {
  student.value = asStudent;
  panel.value = stage.value === "draft" ? "edit" : null;
  unpaid.value = false;
  draft.value = { ...account.value };
}

// 데모를 다시 체험할 수 있도록 초기 상태로 되돌린다.
function restart() {
  stage.value = "draft";
  revised.value = false;
  account.value = original();
  reason.value = "";
  switchRole(true);
}

// 실제 계좌를 입력하지 않아도 되도록 예시 값을 채운다.
function fillExample() {
  const alternate = {
    bank: "예시은행",
    number: "0007654321",
    holder: "이가상",
  };
  const key =
    stage.value === "waiting" && reason.value === "은행명 오류"
      ? "bank"
      : stage.value === "waiting" && reason.value === "예금주 불일치"
        ? "holder"
        : "number";
  draft.value[key] =
    account.value[key] === alternate[key] ? original()[key] : alternate[key];
}

// 입력한 내용을 검사하고 저장 요청을 전달한다.
function save() {
  if (!canEdit.value || !valid.value || panel.value !== "review") return;
  if (stage.value !== "draft" && !changed.value) return;
  account.value = { ...draft.value };
  revised.value = stage.value === "waiting";
  stage.value = stage.value === "waiting" ? "updated" : "open";
  panel.value = null;
}

// 예시 후원자가 선택한 사유로 계좌 수정을 요청한다.
function requestFix() {
  if (
    student.value ||
    stage.value !== "revealed" ||
    !unpaid.value ||
    !reason.value
  )
    return;
  stage.value = "waiting";
  panel.value = null;
  unpaid.value = false;
}

// 체험용 계좌 변경을 데모 상태에 반영한다.
function send() {
  if (student.value || stage.value !== "revealed" || panel.value !== null)
    return;
  stage.value = "paid";
  panel.value = null;
  account.value = draft.value = original();
}
const notice = computed(() => {
  if (stage.value === "waiting")
    return student.value
      ? "후원자가 계좌 수정을 요청했습니다."
      : "신청자에게 수정 요청을 보냈습니다.";
  if (stage.value === "updated")
    return student.value
      ? "기존 후원자에게 수정 완료를 알렸습니다."
      : "신청자가 수령 계좌를 수정했습니다.";
  return "";
});
</script>

<template>
  <div class="stack rehearsal">
    <aside>
      <div class="between">
        <strong>DEMO · 가상 신청 1건</strong>
        <button class="reset" @click="restart">
          <RotateCcw :size="15" />처음부터
        </button>
      </div>
      <div class="roles" role="group" aria-label="체험할 역할">
        <button
          v-for="(title, i) in ['신청자', '후원자']"
          :key="title"
          :aria-pressed="student === (i === 0)"
          :disabled="stage === 'draft' && i === 1"
          @click="student !== (i === 0) && switchRole(i === 0)"
        >
          {{ title }} 화면
        </button>
      </div>
      <small
        >가상 정보만 사용하세요. 실제 송금이나 이메일 발송은 없습니다.</small
      >
    </aside>
    <section>
      <ol aria-label="교통비 진행 단계">
        <li
          v-for="(name, i) in steps"
          :key="name"
          :class="{ reached: i <= step }"
          :aria-current="i === step ? 'step' : undefined"
        >
          {{ name }}
        </li>
      </ol>
      <div class="summary">
        <div class="between">
          <b>오는 길 · 자차</b
          ><strong role="status">{{ labels[stage] }}</strong>
        </div>
        <div class="between">
          <span>익산 → 세종캠퍼스</span
          ><b class="amount">{{ amount.toLocaleString("ko-KR") }}원</b>
        </div>
      </div>
      <div v-if="notice" class="notice" role="status">
        <strong><Bell :size="17" /> {{ notice }}</strong>
        <p v-if="stage === 'waiting'">사유 · {{ reason }}</p>
        <p v-if="stage === 'waiting'">
          기존 매칭은 유지됩니다.
          {{
            student ? "계좌만 수정하면 됩니다." : "이전 계좌로 송금하지 마세요."
          }}
        </p>
        <p v-else>
          {{
            student
              ? "사진과 신청 금액은 그대로 유지됩니다."
              : "이전 계좌 대신 수정된 계좌를 확인한 뒤 송금해 주세요."
          }}
        </p>
      </div>

      <template v-if="stage === 'paid'">
        <div class="done">
          <Check :size="30" aria-hidden="true" />
          <h2>
            {{
              student
                ? "후원자가 송금 완료를 표시했습니다."
                : "송금 완료를 표시했습니다."
            }}
          </h2>
          <p>가상 후원이 끝났습니다. 수령 계좌는 더 이상 표시되지 않습니다.</p>
        </div>
        <button @click="restart">다시 체험하기</button>
      </template>
      <template v-else-if="student">
        <form
          v-if="canEdit && panel === 'edit'"
          class="stack"
          autocomplete="off"
          @submit.prevent="panel = 'review'"
        >
          <div class="between">
            <h2>본인 명의 수령 계좌</h2>
            <button type="button" class="example" @click="fillExample">
              예시 채우기
            </button>
          </div>
          <label
            >은행<input v-model.trim="draft.bank" required maxlength="30"
          /></label>
          <label
            >계좌번호<input
              v-model="draft.number"
              required
              inputmode="numeric"
              pattern="[0-9]{6,20}"
              maxlength="20"
              placeholder="숫자 6~20자리"
          /></label>
          <small v-if="!/^\d{6,20}$/.test(draft.number)"
            >계좌번호는 하이픈 없이 숫자 6~20자리로 입력해 주세요.</small
          >
          <label
            >예금주<input v-model.trim="draft.holder" required maxlength="30"
          /></label>
          <p v-if="stage !== 'draft' && !changed">
            수정할 항목을 바꾸거나 ‘예시 채우기’를 눌러 보세요.
          </p>
          <button
            class="primary"
            :disabled="!valid || (stage !== 'draft' && !changed)"
          >
            계좌 확인하기
          </button>
          <button
            v-if="stage !== 'draft'"
            type="button"
            @click="switchRole(true)"
          >
            취소
          </button>
        </form>
        <template v-else-if="panel === 'review'">
          <h2>수령 계좌가 맞습니까?</h2>
          <div class="account">
            <b>{{ draft.bank }} · {{ draft.holder }}</b>
            <span>{{ draft.number }}</span>
          </div>
          <p>이 계좌는 매칭된 후원자 한 명에게만 제공됩니다.</p>
          <button class="primary" @click="save">
            {{ stage === "draft" ? "확인 후 신청하기" : "확인 후 수정하기" }}
          </button>
          <button @click="panel = 'edit'">다시 수정하기</button>
        </template>
        <template v-else>
          <p v-if="stage === 'open'">
            후원자가 예약하기 전까지 수령 계좌를 수정할 수 있습니다.
          </p>
          <p v-else-if="!notice">
            후원자가 예약했습니다. 계좌 수정 요청을 받으면 이곳에서 변경할 수
            있습니다.
          </p>
          <button v-if="canEdit" class="primary" @click="panel = 'edit'">
            계좌 정보 수정하기
          </button>
          <button v-if="stage !== 'waiting'" @click="switchRole(false)">
            후원자 화면으로 <ArrowRight :size="17" />
          </button>
        </template>
      </template>

      <button
        v-else-if="stage === 'open'"
        class="primary"
        @click="stage = 'reserved'"
      >
        후원하기
      </button>
      <button
        v-else-if="stage === 'reserved' || stage === 'updated'"
        class="primary"
        @click="stage = 'revealed'"
      >
        {{ stage === "updated" ? "수정된 계좌 확인하기" : "계좌 확인하기" }}
      </button>
      <template v-else-if="stage === 'waiting'">
        <p>수정 대기 중에는 계좌 열람과 송금 완료 표시가 잠깁니다.</p>
        <button class="primary" @click="switchRole(true)">
          신청자 화면으로 <ArrowRight :size="17" />
        </button>
      </template>
      <template v-else-if="stage === 'revealed'">
        <div class="account">
          <strong
            ><Landmark :size="17" />
            {{ revised ? "수정된 수령 계좌" : "수령 계좌" }}</strong
          >
          <span>{{ account.number }}</span>
          <b>{{ account.bank }} · {{ account.holder }}</b>
        </div>
        <TransferAmount :amount="amount" />
        <form
          v-if="panel === 'reason'"
          class="stack"
          @submit.prevent="requestFix"
        >
          <fieldset>
            <legend>수정 요청 사유</legend>
            <label v-for="r in reasons" :key="r" class="choice">
              <input
                type="radio"
                v-model="reason"
                :value="r"
                name="reason"
                required
              />{{ r }}
            </label>
          </fieldset>
          <label class="agree"
            ><input v-model="unpaid" required type="checkbox" />아직 송금하지
            않았으며, 기존 계좌로 송금하지 않겠습니다.</label
          >
          <button class="primary" :disabled="!reason || !unpaid">
            수정 요청 보내기
          </button>
          <button type="button" @click="panel = null">취소</button>
        </form>
        <template v-else>
          <p>계좌가 다르면 송금 전에 수정을 요청하세요.</p>
          <button
            class="fix"
            @click="
              reason = '';
              unpaid = false;
              panel = 'reason';
            "
          >
            계좌 수정 요청
          </button>
          <ConfirmTransfer
            label="가상 신청 · 익산 → 세종캠퍼스"
            :amount="amount"
            @confirm="send"
          />
        </template>
      </template>
    </section>
  </div>
</template>
<style scoped src="../styles/DemoAccount.css"></style>
