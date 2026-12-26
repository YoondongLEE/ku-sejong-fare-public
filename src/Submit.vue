<script setup lang="ts">
import { localRide, travelWindow } from "./travel";
import RefundTerms from "./RefundTerms.vue";
import { computed, ref, watch } from "vue";
import CertificateGuide from "./CertificateGuide.vue";
import ReceiptGuide from "./ReceiptGuide.vue";
import Upload from "./Upload.vue";
import VerificationPrivacy from "./VerificationPrivacy.vue";
import { demo } from "./api";
const props = defineProps<{ view: string; m: any }>();
const emit = defineEmits(["send"]);
const alumni = props.m.role === "alumni";
const info = ref({
  name: demo ? "김가상" : "",
  department: demo ? "경영학과" : "",
  number: demo ? "2026123456" : "",
});
const photo = ref("");
const publication = ref(false);
const department = ref(demo ? "경영학부" : "");
const cohort = ref(demo ? "26" : "");
const message = ref("");
const verificationConsent = ref<"" | "required" | "all">("");
const privacyOpen = ref(false);
const proof = ref(
  !alumni || props.m.alumniKupid || demo ? "kupid" : "certificate",
);
watch(proof, () => {
  photo.value = "";
  info.value.number = "";
  verificationConsent.value = "";
});
const dir = ref(
  ["오는 길", "귀가"].find(
    (d) =>
      !props.m.rows.some(
        (x: any) => x.direction === d && x.status !== "NEEDS_CHANGES",
      ),
  ) || "오는 길",
);
const leg = (i = 0) => ({
  method: i ? (demo ? "고속버스" : "시내버스") : "기차",
  date: demo ? "2026-12-23" : "",
  time: demo ? "20:05" : "",
  route: demo ? (i ? "조치원역 → 학교" : "서울 → 조치원역") : "",
  won: demo ? (i ? 1500 : 13800) : (null as null | number),
  photo: "",
});
const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const legs = ref(demo ? [leg(), leg(1)] : [leg()]);
const agreedVersion = ref("");
watch(
  () => [photo.value, ...legs.value.map((l) => l.photo)],
  () => {
    verificationConsent.value = "";
    if (props.view === "request") publication.value = false;
  },
);
watch(
  [dir, legs],
  () => {
    agreedVersion.value = "";
  },
  { deep: true },
);
const remaining = computed(() =>
  Math.max(
    0,
    props.m.cap -
      (props.m.rows ?? [])
        .filter(
          (x: any) => x.direction !== dir.value && x.status !== "NEEDS_CHANGES",
        )
        .reduce((sum: number, x: any) => sum + x.amount, 0),
  ),
);
const amount = computed(() =>
  Math.min(
    remaining.value,
    legs.value.reduce((n, x) => n + Number(x.won), 0),
  ),
);
const bank = ref(demo ? "가상은행" : ""),
  holder = ref(demo ? "김가상" : ""),
  number = ref(demo ? "DEMO-ONLY" : "");
const incomplete = computed(
  () =>
    (props.view === "request" &&
      (!remaining.value || !props.m.refundTerms?.wording)) ||
    (!demo &&
      (props.view === "request"
        ? !photo.value || legs.value.some((x) => !x.photo)
        : !photo.value)),
);
function submit() {
  if (
    props.view === "verify" &&
    (incomplete.value || !verificationConsent.value)
  )
    return;
  if (
    props.view === "request" &&
    (incomplete.value ||
      !publication.value ||
      !agreedVersion.value ||
      agreedVersion.value !== props.m.refundTerms?.version)
  )
    return;
  if (
    props.view === "verify" &&
    proof.value === "kupid" &&
    !demo &&
    !confirm(
      `입력한 이름과 학번이 KUPID 화면과 일치하나요?\n\n${info.value.name.trim()} · ${info.value.number}\n\n수정하려면 취소를 눌러 주세요.`,
    )
  )
    return;
  const consent =
    verificationConsent.value === "all" && !demo ? { vision: "vision-v1" } : {};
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
        termsAccepted: true,
        termsVersion: agreedVersion.value,
        direction: dir.value,
        legs: legs.value.map(({ method, route, won, date, time }) => ({
          paidAt: date + "T" + (date === "2026-12-23" ? time : "00:00"),
          method,
          route,
          won,
        })),
        account: {
          bank: bank.value,
          number: number.value,
          holder: holder.value,
        },
        publication: "direct-v1",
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
          ...(proof.value === "certificate"
            ? {}
            : { number: info.value.number, proof: "kupid" }),
        },
        ...(proof.value === "kupid" ? { numberNotice: "review-v1" } : {}),
        ...consent,
        files,
      },
      "/verify",
    );
}
</script>
<template>
  <form autocomplete="off" @submit.prevent="submit" class="stack">
    <p v-if="demo" class="note">
      가상 시연 전용입니다. 가상의 개인정보와 사진만 사용합니다.
    </p>
    <template v-if="view === 'request'">
      <section>
        <h2>이동 방향</h2>
        <div class="pair">
          <button
            v-for="d in ['오는 길', '귀가']"
            type="button"
            :class="{ primary: dir === d }"
            @click="dir = d"
            :disabled="
              m.rows.some(
                (x: any) => x.direction === d && x.status !== 'NEEDS_CHANGES',
              )
            "
          >
            {{ d }}
          </button>
        </div>
        <p>
          <b class="keep">{{ travelWindow }}</b>에 실제로 이용한 교통비를
          지원합니다. 편도만 신청하거나, 왕복이면 오는 길과 귀가를 각각 한 번씩
          신청하세요.
        </p>
        <p>
          제출하면 별도 심사 없이 바로 게시됩니다. 신청자는 본인이 적은 내용과
          제출한 증빙에 책임을 집니다.
        </p>

        <p>
          왕복 최대 <b>{{ m.cap.toLocaleString() }}원</b> ·
          <span class="keep"
            >남은 한도 <b>{{ remaining.toLocaleString() }}원</b></span
          >
        </p>
        <p v-if="!remaining">지원 한도를 모두 사용했습니다.</p>
      </section>
      <section>
        <h2>후원자에게 전할 글</h2>
        <p>
          신청 번호, 방향, 교통수단, 금액과 아래 정보는 매칭 대기 및 지원 완료
          목록에 공개됩니다. 실명과 연락처는 적지 마세요.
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
          인증된 졸업생이 매칭 대기 중 현장 사진과 영수증을 볼 수 있습니다.
          얼굴, 상세 주소, 이름, 연락처, 카드·계좌번호, 예매번호와 QR·바코드는
          미리 가려 주세요.
        </p>
        <Upload v-model="photo" />
      </section>
      <section><ReceiptGuide /></section>
      <section v-for="(l, i) in legs" :key="i">
        <div class="between">
          <h2>교통편 {{ i + 1 }}</h2>
          <button
            v-if="legs.length > 1"
            type="button"
            @click="legs.splice(i, 1)"
          >
            삭제
          </button>
        </div>
        <label
          >교통수단<select v-model="l.method">
            <option
              v-for="t in [
                '기차',
                '고속버스',
                '비행기',
                '시내버스',
                '지하철',
                '택시',
              ]"
            >
              {{ t }}
            </option>
          </select></label
        >
        <label
          >{{ localRide(l.method) ? "영수증 발급일" : "승차권·항공권 결제일" }}
          <input
            type="date"
            v-model="l.date"
            required
            :min="localRide(l.method) ? '2026-12-26' : '2026-12-23'"
            :max="
              localRide(l.method) && today > '2026-12-28' ? '2026-12-28' : today
            "
          />
        </label>
        <label v-if="!localRide(l.method) && l.date === '2026-12-23'"
          >결제 시각 (한국 시간 20시부터)
          <input type="time" required v-model="l.time" min="20:00" />
        </label>
        <label
          >이용 구간<input
            v-model.trim="l.route"
            placeholder="서울역 → 조치원역"
            required
            minlength="2"
            maxlength="80"
        /></label>
        <label
          >실결제액 (원)<input
            v-model.number="l.won"
            type="number"
            inputmode="numeric"
            required
            min="1"
            max="99999999"
        /></label>
        <b>실제 이용일·이용 완료 내역·구간·실결제액이 보이는 증빙</b
        ><Upload v-model="l.photo" />
      </section>
      <button
        v-if="legs.length < 3"
        type="button"
        @click="legs.push(leg(legs.length))"
      >
        ＋ 교통편 추가 ({{ legs.length }}/3)
      </button>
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
          후원 예약이 들어오면 ‘내 요청’에서 계좌 제공에 동의합니다. 동의한
          후원자 한 명만 계좌를 볼 수 있습니다.
        </p>
      </section>
      <div class="between">
        <b>지원 요청액</b>
        <h2>{{ amount.toLocaleString() }}원</h2>
      </div>
    </template>
    <section v-else-if="view === 'verify'">
      <h2>{{ alumni ? "졸업" : "학적" }} 증빙</h2>
      <label v-if="alumni && (demo || m.alumniKupid)"
        >졸업 인증 방법
        <select v-model="proof">
          <option value="kupid">KUPID 학적정보</option>
          <option value="certificate">졸업증명서</option>
        </select>
      </label>
      <CertificateGuide :alumni="alumni" :proof="proof" />
      <p v-if="proof === 'certificate'">
        졸업증명서에 적힌 이름과 학과명 또는 전공명 전체를 입력합니다.
      </p>
      <p v-else>
        한글 이름은 학적정보와 같게 입력합니다. 소속은 학과명이나 전공명 중
        하나만 입력해도 됩니다.
      </p>
      <label>이름<input required maxlength="30" v-model="info.name" /></label
      ><label
        >소속 학과<input required maxlength="50" v-model="info.department"
      /></label>
      <label v-if="proof === 'kupid'"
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
      <small v-if="proof === 'kupid'" id="number-notice">
        입력한 학번은 심사 중에만 암호화해 보관하며, 관리자가 증빙과 함께
        확인합니다.
      </small>
      <small
        >이미지 한 장을 제출합니다.
        <span class="keep">JPG, PNG, WebP · 최대 12MB</span></small
      >
      <Upload
        :key="proof"
        v-model="photo"
        :certificate="m.certificateUploadVersion === 2"
      />
    </section>
    <section v-if="view === 'request'">
      <RefundTerms
        party="student"
        :terms="m.refundTerms"
        v-model="agreedVersion"
      />
    </section>
    <div v-if="view === 'verify'" class="verification-consent">
      <label class="agree">
        <input
          type="checkbox"
          required
          :checked="!!verificationConsent"
          aria-describedby="consent-scope"
          @change="verificationConsent = verificationConsent ? '' : 'all'"
        />
        <span>{{
          verificationConsent === "required"
            ? "필수 항목에만 동의합니다."
            : "개인정보 처리 전체 동의"
        }}</span>
      </label>
      <small id="consent-scope" aria-live="polite">
        <template v-if="verificationConsent === 'required'"
          >심사 자료 수집·이용에만 동의합니다. Google 추가 판독은 사용하지
          않습니다.</template
        >
        <template v-else
          >심사 자료 수집·이용(필수) 및 Google 추가 판독(선택)<br />
          추가 판독 시 증빙 전체가 Google로 전송되며 국외에서 처리될 수
          있습니다.</template
        >
      </small>
      <div class="consent-links">
        <a
          href="/privacy"
          aria-haspopup="dialog"
          @click.prevent="privacyOpen = true"
          >개인정보 처리 안내</a
        >
        <button
          type="button"
          @click="
            verificationConsent =
              verificationConsent === 'required' ? 'all' : 'required'
          "
        >
          {{ verificationConsent === "required" ? "전체 동의" : "필수만 동의" }}
        </button>
      </div>
    </div>
    <label v-else class="agree">
      <input required type="checkbox" v-model="publication" />
      <span
        ><RouterLink to="/privacy" target="_blank"
          >개인정보 처리 안내</RouterLink
        >를 확인하고 신청 정보 수집·이용, 학과·학번 두 자리와 글의 공개, 매칭
        대기 중 인증 졸업생에게 이용 구간·현장 사진·영수증을 제공하는 데
        동의합니다.</span
      >
    </label>
    <button class="primary" :disabled="incomplete">
      {{ view === "request" ? "교통비 신청하기" : "심사 요청하기" }}
    </button>
  </form>
  <VerificationPrivacy
    v-if="privacyOpen && view === 'verify'"
    :m="m"
    @close="privacyOpen = false"
  />
</template>

<style scoped>
.verification-consent .agree {
  min-height: 32px;
}
.verification-consent small {
  display: block;
  margin-left: 29px;
}
.consent-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0 20px;
  margin-left: 29px;
}
.consent-links a,
.consent-links button {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  border: 0;
  padding: 0;
  color: var(--ku);
  text-decoration: underline;
  text-underline-offset: 3px;
  font-size: 14px;
  font-weight: 600;
}
</style>
