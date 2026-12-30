<!-- 학적 인증과 지원 신청의 필수 항목을 검증하고 제출 자료를 구성한다. -->
<script setup lang="ts">
import DisputeConsent from "./DisputeConsent.vue";
import { travelWindow } from "./travel";
import ExpenseFields from "./ExpenseFields.vue";
import { useExpenseItems, type SubmissionProps } from "./useExpenseItems";
import RefundTerms from "./RefundTerms.vue";
import { computed, ref, watch } from "vue";
import CertificateGuide from "../account/CertificateGuide.vue";
import Upload from "../shared/Upload.vue";
import { imageFormats, maxImageMB } from "../shared/encodeUpload";
import VerificationPrivacy from "../account/VerificationPrivacy.vue";
import { demo } from "../api";
import { requestNumber } from "../shared/requestNumber";
const props = defineProps<SubmissionProps>();
const emit = defineEmits(["send"]);
const preview = demo && props.m.demoPreview === true;
const sample = ref(false);
const info = ref({
  name: demo && !preview ? "김가상" : "",
  department: demo && !preview ? "경영학과" : "",
  number: demo && !preview ? "2026123456" : "",
});

// 예시 신청으로 바꿀 때 이전 동의를 재사용하지 않는다.
function useExample() {
  verificationConsent.value = false;
  info.value = {
    name: "김가상",
    department: "경영학과",
    number: "2026123456",
  };
  sample.value = true;
}
const photo = ref("");
const publication = ref(false);
const disputeConsent = ref(false);
const accountConsent = ref(false);
const department = ref(demo ? "경영학부" : "");
const cohort = ref(demo ? "26" : "");
const message = ref("");
const verificationConsent = ref(false);
const privacyOpen = ref(false);

const items = useExpenseItems(props, {
  accountConsent,
  disputeConsent,
  publication,
  verificationConsent,
  photo,
});
const { category, dir, legs, isExpense, agreedVersion, amount } = items;
const bank = ref(demo ? "가상은행" : ""),
  holder = ref(demo ? "김가상" : ""),
  number = ref(demo ? "DEMO-ONLY" : "");
// 계좌나 이동 방향이 바뀌면 이전 입력에 대한 동의를 해제한다.
watch([bank, holder, number, dir], () => {
  accountConsent.value = false;
  disputeConsent.value = false;
});
const incomplete = computed(
  () =>
    (preview && !sample.value && !photo.value) ||
    (props.view === "request" &&
      (isExpense.value
        ? !props.m.refundTerms?.expense_wording
        : !props.m.refundTerms?.wording)) ||
    (!demo &&
      (props.view === "request"
        ? !photo.value || legs.value.some((x) => !x.photo)
        : !photo.value)),
);

// 입력 검사를 통과한 값과 현재 동의 상태를 묶어 상위 화면으로 보낸다.
function submit() {
  if (
    props.view === "verify" &&
    (incomplete.value || !verificationConsent.value)
  )
    return;
  if (
    props.view === "request" &&
    (incomplete.value ||
      legs.value.some(
        (item) => item.won === null || item.won < 1 || item.won > 99999999,
      ) ||
      !publication.value ||
      !accountConsent.value ||
      !disputeConsent.value ||
      !agreedVersion.value ||
      agreedVersion.value !== props.m.refundTerms?.version)
  )
    return;
  if (
    props.view === "verify" &&
    (!demo || preview) &&
    !confirm(
      `입력한 이름과 학번이 KUPID 화면과 일치하나요?\n\n${info.value.name.trim()} · ${info.value.number}\n\n수정하려면 취소를 눌러 주세요.`,
    )
  )
    return;
  if (
    props.view === "request" &&
    !demo &&
    !confirm(
      `수령 계좌가 맞습니까?\n\n${bank.value.trim()} · ${number.value} · ${holder.value.trim()}\n\n신청 금액 ${amount.value.toLocaleString("ko-KR")}원\n수정하려면 취소를 눌러 주세요.`,
    )
  )
    return;
  const consent =
    verificationConsent.value && !demo ? { vision: "vision-v1" } : {};
  const files = demo
    ? []
    : props.view === "request"
      ? [photo.value, ...legs.value.map((x) => x.photo)]
      : [photo.value];
  if (props.view === "request")
    emit(
      "send",
      "request",
      {
        fundingConsent: "multiple-v1",
        ...(props.revision
          ? { id: props.revision.id, created: props.revision.revisionVersion }
          : {}),
        termsAccepted: true,
        termsVersion: agreedVersion.value,
        direction: isExpense.value ? category.value : dir.value,
        legs: legs.value.map(
          ({ method, route, won, date, time, passengers }) => ({
            paidAt: date + "T" + (date === "2026-12-23" ? time : "00:00"),
            method,
            ...(method === "택시" ? { passengers } : {}),
            route,
            won,
          }),
        ),
        account: {
          bank: bank.value,
          number: number.value,
          holder: holder.value,
        },
        accountConsent: "matched-account-v1",
        disputeConsent: "dispute-account-v2",
        publication: "direct-v2",
        department: department.value.trim(),
        cohort: cohort.value,
        message: message.value.trim(),
        files,
      },
      "/my",
    );
  else if (props.view === "verify")
    emit(
      "send",
      "verify",
      {
        details: {
          name: info.value.name,
          department: info.value.department,
          number: info.value.number,
          proof: "kupid",
        },
        numberNotice: "review-v1",
        ...consent,
        files,
      },
      "/verify",
    );
}
</script>
<template>
  <form autocomplete="off" @submit.prevent="submit" class="stack">
    <p v-if="demo && !preview" class="note">
      가상 시연 전용입니다. 가상의 개인정보와 사진만 사용합니다.
    </p>
    <template v-if="view === 'request'">
      <p class="note" v-if="revision">
        {{ requestNumber(revision.id) }} · {{ revision.direction }} 신청을
        보완합니다.
      </p>
      <section v-if="m.expenseVersion === 1 && m.refundTerms?.expense_wording">
        <h2>지원 항목</h2>
        <div class="categories" role="group" aria-label="지원 항목">
          <button
            v-for="kind in ['교통비', '식비', '숙박비']"
            :key="kind"
            type="button"
            :aria-pressed="category === kind"
            :class="{ primary: category === kind }"
            :disabled="!!revision && category !== kind"
            @click="category = kind"
          >
            {{ kind }}
          </button>
        </div>
        <small
          >항목별로 따로 신청해 주세요. 한 번에 총액을 올리면 선배 한 명이
          전액을 후원하거나 여러 명이 나눠 후원할 수 있습니다.</small
        >
      </section>
      <section>
        <p v-if="revision?.funded">
          이미 받은 {{ revision.funded.toLocaleString("ko-KR") }}원을 포함해
          원래 신청 총액을 입력해 주세요. 남은 금액만 다시 게시됩니다.
        </p>
        <template v-if="isExpense">
          <h2>{{ category }} 지원 기준</h2>
          <p>
            이용일 제한은 없습니다. 학생총회 참석을 위해 실제 이용한 비용 중
            본인 부담액만 신청하세요. 함께 결제했다면 본인 몫만 입력하세요.
          </p>
          <p>
            현장 사진은 다시 쓸 수 있습니다. 영수증 한 장당 한 번만 신청하세요.
            예약만 한 내역과 취소·환불 금액은 제외합니다.
          </p>
        </template>
        <template v-else
          ><h2>이동 방향</h2>
          <div class="pair">
            <button
              v-for="d in ['오는 길', '귀가']"
              type="button"
              :class="{ primary: dir === d }"
              @click="dir = d"
              :aria-pressed="dir === d"
              :disabled="!!revision && revision.direction !== d"
            >
              {{ d }}
            </button>
          </div>
          <p>
            <b class="keep">{{ travelWindow }}</b>에 실제로 이용한 교통비를
            지원합니다. 같은 방향도 횟수 제한 없이 신청할 수 있습니다. 현장
            사진은 다시 사용할 수 있지만, 같은 교통비는 한 번만 신청하세요.
          </p></template
        >
        <p>
          제출하면 별도 심사 없이 바로 게시됩니다. 신청자는 본인이 적은 내용과
          제출한 증빙에 책임을 집니다. 신고가 접수되면 처리 기간에 운영자가 가입
          이메일과 신청 내역, 남아 있는 증빙을 확인합니다. 수령 계좌의 신고용
          보관 동의는 필수입니다.
        </p>
      </section>
      <section>
        <h2>후원자에게 전할 글</h2>
        <p>
          신청 번호,
          {{ isExpense ? "지원 항목" : "방향, 교통수단, 택시 탑승 인원" }},
          금액과 아래 정보는 매칭 대기 및 지원 완료 목록에 공개됩니다. 실명과
          연락처는 적지 마세요.
        </p>
        <label
          >학과·전공<input
            required
            v-model="department"
            maxlength="50"
            pattern=".*[가-힣A-Za-z].*"
            placeholder="예) 경영학부"
        /></label>
        <label
          >학번 <small>입학 연도 끝 두 자리</small
          ><input
            required
            v-model="cohort"
            maxlength="2"
            pattern="[0-9]{2}"
            inputmode="numeric"
            placeholder="예) 26"
        /></label>
        <label
          >후배의 한마디 (선택)<input
            v-model="message"
            maxlength="120"
            placeholder="선배에게 전할 글을 적어 주세요 (120자 이내)"
        /></label>
      </section>
      <section>
        <h2>현장 사진</h2>
        <p>
          갤러리에서 행사 표지와 촬영 날짜·시각·장소가 함께 보이는 상세 화면을
          캡처해 주세요.
        </p>
        <p class="note">
          얼굴, 상세 주소, 이름, 연락처, 카드·계좌번호, 예매번호와 QR·바코드는
          미리 가려 주세요.
        </p>
        <small
          >현장 사진과 항목별 증빙은 자동으로 압축됩니다. {{ imageFormats }} ·
          장당 최대 {{ maxImageMB }}MB</small
        >
        <Upload v-model="photo" />
      </section>
      <ExpenseFields :items="items" />
      <section>
        <h2>본인 명의 수령 계좌</h2>
        <label
          >예금주<input
            required
            v-model="holder"
            :readonly="demo"
            maxlength="30" /></label
        ><label
          >은행<input
            required
            v-model="bank"
            :readonly="demo"
            maxlength="30" /></label
        ><label
          >계좌번호<input
            required
            v-model="number"
            :readonly="demo"
            inputmode="numeric"
            pattern="[0-9]{6,20}"
            placeholder="숫자만 입력"
        /></label>
        <p>
          분할 후원 시 여러 후원자가 순차적으로 송금을 위해
          은행·계좌번호·예금주를 확인합니다. 이체 후 후원자는 계좌 정보를 즉시
          삭제해야 합니다. 일부만 후원되면 남은 금액과 증빙이 다시 게시됩니다.
          동의하지 않으면 신청할 수 없습니다.
        </p>
        <label class="agree">
          <input type="checkbox" required v-model="accountConsent" />
          <span
            >[필수] 매칭된 후원자에게 계좌 정보를 제공하는 데 동의합니다.</span
          >
        </label>
        <DisputeConsent v-model="disputeConsent" />
      </section>
      <div class="between">
        <b>지원 요청액</b>
        <h2>{{ amount.toLocaleString("ko-KR") }}원</h2>
      </div>
    </template>
    <section v-else-if="view === 'verify'">
      <h2>학적 증빙</h2>
      <button v-if="preview" type="button" @click="useExample">
        {{ sample ? "가상 정보·증빙 다시 채우기" : "가상 정보·증빙 채우기" }}
      </button>
      <CertificateGuide />
      <p>
        한글 이름은 학적정보와 같게 입력합니다. 소속은 학과명이나 전공명 중
        하나만 입력해도 됩니다.
      </p>
      <label>이름<input required maxlength="30" v-model="info.name" /></label
      ><label
        >소속 학과<input required maxlength="50" v-model="info.department"
      /></label>
      <label
        >학번<input
          required
          inputmode="numeric"
          pattern="(19|20)[0-9]{8}"
          maxlength="10"
          placeholder="학번 10자리"
          aria-describedby="number-notice"
          v-model="info.number"
        />
      </label>
      <small id="number-notice">
        입력한 학번은 심사 중에만 암호화해 보관하며, 관리자가 증빙과 함께
        확인합니다.
      </small>
      <small
        >이미지 한 장을 제출합니다. {{ imageFormats }} ·
        <span class="keep">최대 {{ maxImageMB }}MB</span></small
      >
      <Upload
        v-model="photo"
        :preview="preview"
        :sample="preview && sample"
        :certificate="m.certificateUploadVersion === 2"
      />
    </section>
    <section v-if="view === 'request'">
      <RefundTerms
        :expense="isExpense ? category : undefined"
        party="student"
        :terms="m.refundTerms"
        v-model="agreedVersion"
      />
    </section>
    <div v-if="view === 'verify'" class="verification-consent">
      <label class="agree">
        <input type="checkbox" required v-model="verificationConsent" />
        <span>개인정보 처리 전체 동의</span>
      </label>
      <a
        href="/privacy"
        aria-haspopup="dialog"
        @click.prevent="privacyOpen = true"
        >개인정보 처리 안내</a
      >
    </div>
    <label v-else class="agree">
      <input required type="checkbox" v-model="publication" />
      <span
        ><RouterLink to="/privacy" target="_blank"
          >개인정보 처리 안내</RouterLink
        >를 확인하고 신청 정보 수집·이용,
        {{ isExpense ? "지원 항목과 금액" : "택시 탑승 인원" }} 및 학과·학번 두
        자리, 글의 공개, 매칭 대기 중 졸업생에게
        {{ isExpense ? "이용일과 이용 내용" : "이용 구간" }}, 현장 사진, 항목별
        증빙({{ isExpense ? "영수증" : "영수증 또는 내비게이션 주행 이력" }})을
        제공하는 데 동의합니다.</span
      >
    </label>
    <button
      class="primary"
      :disabled="incomplete || (view === 'request' && !disputeConsent)"
    >
      {{ view === "request" ? category + " 신청하기" : "심사 요청하기" }}
    </button>
  </form>
  <VerificationPrivacy
    v-if="privacyOpen && view === 'verify'"
    :m="m"
    @close="privacyOpen = false"
  />
</template>
<style scoped>
.categories {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.categories button {
  padding-inline: 2px;
}
.verification-consent .agree {
  min-height: 32px;
}
.verification-consent a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin-left: 29px;
  color: var(--ku);
  text-decoration: underline;
  text-underline-offset: 3px;
  font-size: 14px;
  font-weight: 600;
}
</style>
