<!-- 역할과 신청 상태에 따라 예약·송금·신고·감사 인사 동작을 연결한다. -->
<script setup lang="ts">
import type { RecordState, OpenedAccount } from "../models";
import FundingAmount from "./FundingAmount.vue";
import TaxiProgress from "../requests/TaxiProgress.vue";
import {
  isExpenseKind,
  methodLabel,
  receiptDate,
  travelWindow,
} from "../requests/travel";
import { requestNumber } from "../shared/requestNumber";
import ThanksNote from "./ThanksNote.vue";
import AccountCorrection from "./AccountCorrection.vue";
import SponsorInfo from "./SponsorInfo.vue";
import PostNotes from "./PostNotes.vue";
import RequestReport from "./RequestReport.vue";
import OfferProof from "./OfferProof.vue";
import ContactLink from "../shared/ContactLink.vue";
import { defineAsyncComponent } from "vue";
import { useRecordList } from "./useRecordList";
import { useRecordActions } from "./useRecordActions";
import TransferPanel from "./TransferPanel.vue";
import { applicationsClosed, displayTime } from "../home/deadlines";
import { demo } from "../api";
const DemoSponsor =
  import.meta.env.DEV && demo
    ? defineAsyncComponent(() => import("../demo/DemoSponsor.vue"))
    : null;
const props = defineProps<{
  m: RecordState;
  view: string;
  opened?: OpenedAccount | null;
  selectedRequest?: number;
}>();
const emit = defineEmits(["send", "demoStep"]);

// 체험용 상태 전환을 실제 예약 처리와 분리한다.
function sendDemo(op: string, body: { id: number; rid?: string }) {
  if (demo) emit("send", op, body);
}
const names: Record<string, string> = {
  PART_HOLD: "신고 검토 중",
  REVIEW: "심사 대기",
  UNMATCHED: "미매칭 종료",
  OPEN: "매칭 대기",
  RESERVED: "예약 중",
  REVEALED: "계좌 열람 완료",
  SENT: "송금 표시 완료",
  RECEIVED: "지원 완료",
  DISPUTED: "신고 검토 중",
  NEEDS_CHANGES: "보완 필요",
};
const { student, active, now, remaining, selected, filter, rows, previous } =
  useRecordList(props);

const { enableFunding, reserve, cancelRequest, act } = useRecordActions(
  props,
  active,
  emit,
);
</script>
<template>
  <div class="stack">
    <template v-if="view === 'fare'">
      <p class="note">
        <template v-if="m.booking"
          >‘후원하기’를 누르면 즉시 15분간 예약됩니다. 한 번에 한 건만 예약할 수
          있으며, 예약 후 내 후원에서 한마디와 공개 정보를 입력할 수
          있습니다.</template
        >
        <template v-else-if="m.ended">후원 예약이 마감되었습니다.</template>
        <template
          v-else-if="
            m.starts && Date.parse(m.starts) > (m.serverTime ?? Date.now())
          "
          >후원 예약은 {{ displayTime(m.starts) }}부터 가능합니다.</template
        >
        <template v-else>현재 후원 예약을 받지 않습니다.</template>
      </p>
      <p v-if="m.booking">
        식비·숙박비는 이용일 제한이 없습니다. 교통비는 실제 이용일이
        <b class="keep">{{ travelWindow }}</b>인지 확인해 주세요.
        기차·고속버스·비행기는 미리 결제할 수 있으니 탑승일을 확인하세요. 사진은
        예약 전에만 열 수 있으며 저장하거나 공유하지 마세요.
      </p>
      <RouterLink class="btn primary" to="/sponsorships">{{
        active ? "진행 중인 후원 확인" : "내 후원 내역"
      }}</RouterLink>
    </template>
    <p v-else-if="student && applicationsClosed(m)" class="note">
      신규 신청이 마감되었습니다.
      <template v-if="m.booking"
        >기존 신청은 계속 후원받을 수 있습니다.</template
      >
    </p>
    <RouterLink v-else-if="student" class="btn primary" to="/request"
      >지원 신청</RouterLink
    >
    <RouterLink v-else class="btn primary" to="/fare"
      >후원 목록 보기</RouterLink
    >
    <RouterLink v-if="demo && view !== 'fare'" class="btn" to="/demo-account">
      데모 · 계좌 수정 요청 체험
    </RouterLink>
    <DemoSponsor
      v-if="DemoSponsor && view === 'sponsorships' && !active"
      :offer="m.demoOffer"
      @send="sendDemo"
    />
    <div
      v-if="view === 'fare' && m.booking && m.expenseVersion === 1"
      class="filters"
      role="group"
      aria-label="후원 항목"
    >
      <button
        v-for="kind in ['전체', '교통비', '식비', '숙박비']"
        :key="kind"
        type="button"
        :aria-pressed="kind === filter"
        :class="{ primary: kind === filter }"
        @click="filter = kind"
      >
        {{ kind }}
      </button>
    </div>
    <p v-if="!rows.length && (view !== 'fare' || m.booking)" class="note">
      {{
        view === "fare" && filter !== "전체"
          ? "매칭 대기 중인 " + filter + " 신청이 없습니다."
          : "아직 표시할 내역이 없습니다."
      }}
    </p>
    <section
      v-for="r in rows"
      :key="[r.id, r.rid].join()"
      :class="{ highlighted: r === selected }"
    >
      <div class="between">
        <b
          ><span v-if="r === selected">선택한 신청 · </span
          >{{ requestNumber(r.id) }} · {{ r.direction }}</b
        ><strong>{{
          r.reported
            ? "신고 확인 중"
            : r.fixReason
              ? "계좌 수정 대기"
              : r.corrected
                ? "계좌 수정 완료"
                : names[r.status]
        }}</strong>
      </div>
      <div class="between">
        <p>{{ isExpenseKind(r.direction) ? "본인 부담액" : r.methods }}</p>
        <h2>
          {{ r.goal && view === "fare" ? "남은 금액 " : ""
          }}{{ r.amount.toLocaleString("ko-KR") }}원
        </h2>
      </div>
      <template v-if="r.goal && r.funded != null">
        <small
          >신청 총액 {{ r.goal.toLocaleString("ko-KR") }}원 · 송금 표시
          {{ r.funded.toLocaleString("ko-KR") }}원</small
        >
        <template v-if="student"
          ><p v-if="r.status === 'OPEN'">
            남은 금액 {{ (r.goal - r.funded).toLocaleString("ko-KR") }}원 · 분할
            후원 가능
          </p>
          <div v-for="part in r.parts" :key="part.rid" class="note">
            <b
              >{{ part.amount.toLocaleString("ko-KR") }}원 ·
              {{ part.pending ? "신고 확인 중" : "송금 표시" }}</b
            >
            <small>{{ new Date(part.at).toLocaleString("ko-KR") }}</small>
            <PostNotes :sponsor="part.post" completed />
            <button
              v-if="part.canReport"
              @click="
                act(
                  'dispute',
                  { id: r.id, rid: part.rid },
                  part.amount.toLocaleString('ko-KR') +
                    '원 미입금·이체 오류를 신고할까요?',
                )
              "
            >
              미입금·오류 신고
            </button>
            <button
              v-if="part.pending"
              @click="
                act(
                  'receive',
                  { id: r.id, rid: part.rid },
                  part.amount.toLocaleString('ko-KR') +
                    '원 입금을 확인하셨나요?',
                )
              "
            >
              입금 확인 후 신고 해제
            </button>
          </div></template
        ></template
      >
      <template v-if="student && r.canEnable"
        ><p>
          현재는 전액 후원만 가능합니다. 여러 선배에게 나눠 받으려면 아래에서
          동의해 주세요.
        </p>
        <button @click="enableFunding(r)">분할 후원 허용</button></template
      >
      <TaxiProgress v-if="r.taxiSplit" :split="r.taxiSplit" :owner="student" />
      <PostNotes
        :student="r.studentPost"
        :sponsor="
          (student && r.goal && !r.active) || (!student && r.active)
            ? null
            : r.sponsorPost
        "
        :thanks="r.thanks"
        :completed="
          r.status === 'RECEIVED' && !r.reported && !(student && r.goal)
        "
      />
      <p v-for="(l, i) in r.legs" :key="i">
        {{ Number(i) + 1 }}. {{ l.route }} ·
        <span class="keep">{{ methodLabel(l) }}</span> ·
        {{ l.won.toLocaleString("ko-KR") }}원
        <small v-if="l.paidAt" class="keep">{{
          receiptDate(l.method, l.paidAt)
        }}</small>
      </p>
      <button
        v-if="demo && student && r.status === 'OPEN' && !r.reported"
        @click="emit('demoStep', 'd1')"
      >
        데모 · 동문 A로 후원하기
      </button>
      <button
        v-if="
          student &&
          view === 'my' &&
          r.status === 'OPEN' &&
          !r.reported &&
          !r.funded &&
          r.cancelVersion
        "
        @click="cancelRequest(r)"
      >
        신청 취소
      </button>
      <template v-if="r.status === 'RECEIVED'">
        <p v-if="student && r.directTransfer" class="note">
          후원자가 송금 완료를 표시했습니다. 은행 앱에서 입금액을 확인해 주세요.
          입금되지 않았거나 금액이 다르면 아래에서 신고할 수 있습니다.
        </p>
        <p v-else-if="!student && r.directTransfer">
          송금 완료를 표시했습니다. 추가로 송금하지 마세요.
        </p>
        <ThanksNote
          v-if="
            r.canThank &&
            r.rid &&
            (student || (demo && r.demoExample && view === 'sponsorships'))
          "
          :key="r.rid"
          :row="{ ...r, rid: r.rid }"
          :simulate="!student"
          @send="(op, b) => emit('send', op, b)"
        />
        <button
          v-if="demo && r.demoStudent && !student"
          @click="emit('demoStep', 's1')"
        >
          데모 · 학생 A로 감사 인사 남기기
        </button>
      </template>
      <RouterLink v-if="r.status === 'RECEIVED'" class="btn" to="/help"
        >취소·환불 신고 안내</RouterLink
      >
      <p v-if="r.reason">{{ r.reason }}</p>
      <template v-if="view === 'fare' && r.status === 'OPEN'">
        <p v-if="r.legs?.some((leg) => leg.method === '자차')" class="note">
          자차 금액은 신청자가 계산한 주유비입니다. 내비게이션 주행 이력의
          운행일·구간·이동 거리를 확인한 뒤 후원 여부를 결정해 주세요.
        </p>
        <p v-if="isExpenseKind(r.direction)" class="note">
          현장 사진과 영수증에서 실제 이용일과 본인 부담액을 확인한 뒤 후원해
          주세요.
        </p>
        <OfferProof
          v-if="r.proofCount"
          :id="r.id"
          :count="r.proofCount"
          :legs="r.legs ?? []"
        />
        <FundingAmount
          v-if="r.goal && r.funded != null"
          :key="[r.id, r.amount].join()"
          :remaining="r.amount"
          :disabled="!!active || !m.booking"
          @reserve="reserve(r, $event)"
        />
        <button
          v-else
          class="primary"
          :disabled="!!active || !m.booking"
          @click="reserve(r)"
        >
          후원하기
        </button>
      </template>
      <RouterLink
        class="btn"
        v-if="r.status === 'NEEDS_CHANGES'"
        :to="{ path: '/request', query: { revise: r.id } }"
        >보완하기</RouterLink
      >
      <template v-if="r.status === 'RESERVED'">
        <b>예약 {{ r.alias }} · {{ remaining(r.expires ?? "") }}</b>
        <small v-if="!student && r.directTransfer"
          >지금 바로 계좌를 확인할 수 있습니다. 계좌를 열기 전까지 예약을 취소할
          수 있습니다.</small
        >
        <p v-if="student && r.directTransfer">
          신청할 때 계좌 제공에 동의했습니다. 후원자가 송금하면 내 요청에서
          확인할 수 있습니다.
        </p>
        <p v-else-if="student">
          동의하면 예약한 후원자 한 명에게 송금에 필요한 예금주, 은행,
          계좌번호를 제공합니다. 열람 전까지 동의를 철회할 수 있습니다.
        </p>
        <button
          class="primary"
          v-if="student && !r.consent"
          @click="act('consent', r)"
        >
          이 후원자에게 계좌 제공 동의
        </button>
        <p v-else-if="!r.directTransfer && (student || !r.consent)">
          {{
            r.consent
              ? "동의 완료 · 열람 대기"
              : "기존 신청 · 학생 동의 대기 중"
          }}
        </p>
        <button v-if="!student || !r.directTransfer" @click="act('cancel', r)">
          {{ student ? (r.consent ? "동의 철회" : "예약 거절") : "예약 취소" }}
        </button>
      </template>
      <SponsorInfo
        v-if="!student && r.rid && (view === 'sponsorships' || r.active)"
        :key="r.rid"
        :row="{ ...r, rid: r.rid, reported: !!r.reported }"
        :prefill="previous"
        :expired="r.status === 'RESERVED' && Date.parse(r.expires ?? '') <= now"
        @send="(op, body) => emit('send', op, body)"
      />
      <button
        class="primary"
        v-if="r.status === 'RESERVED' && !student && r.consent"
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
      <AccountCorrection
        v-if="
          r.accountVersion != null &&
          (student ? r.fixReason || r.cancelVersion : r.status === 'REVEALED')
        "
        :key="[r.id, r.rid, r.accountVersion, r.fixReason].join(':')"
        :row="{ ...r, accountVersion: r.accountVersion }"
        :student="student"
        :sharing="!!m.sharing"
        @send="(op, b) => emit('send', op, b)"
      />
      <TransferPanel
        v-if="r.status === 'REVEALED' && !student && !r.fixReason"
        :r="r"
        :opened="opened"
        :sharing="!!m.sharing"
        @action="act"
      />
      <button
        v-if="
          student &&
          (r.status === 'DISPUTED' ||
            (!r.directTransfer && ['REVEALED', 'SENT'].includes(r.status)))
        "
        class="primary"
        @click="
          act(
            'receive',
            r,
            '은행 앱에서 전액 입금을 확인하셨습니까? 확인 후 되돌릴 수 없습니다.',
          )
        "
      >
        {{ r.status === "DISPUTED" ? "입금 확인 후 신고 해제" : "수령 확인" }}
      </button>
      <button
        v-if="
          student &&
          !r.fixReason &&
          (r.canDispute || ['REVEALED', 'SENT'].includes(r.status))
        "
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
      <RequestReport
        :expense="isExpenseKind(r.direction)"
        v-if="!student && !r.reported && r.status === 'OPEN'"
        :id="r.id"
        eligible
        @report="emit('send', 'report', $event)"
      />
    </section>
  </div>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.filters button {
  padding-inline: 1px;
  font-size: 15px;
}
/* 계좌를 고치는 중에 이전 계좌로 송금하는 동작을 숨긴다. */
section:has(.correction form) > .transfer {
  display: none;
}
.highlighted {
  border-color: var(--ku);
}
.highlighted .between:first-child b span {
  color: var(--ku);
}
</style>
