<!-- 전체 마감 화면의 결산. 2026년 12월 30일 기준 집계값만 사용한다. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { ChartColumn, ChevronDown, ChevronUp } from "lucide-vue-next";

const expenses = [
  { label: "오는 길 교통비", amount: 3739496, count: 200 },
  { label: "귀가 교통비", amount: 4419037, count: 150 },
  { label: "식비", amount: 1106150, count: 46 },
  { label: "숙박비", amount: 515800, count: 9 },
];
const measure = ref<"amount" | "count">("amount");
const unit = computed(() => (measure.value === "amount" ? "원" : "건"));
const total = computed(() =>
  expenses.reduce((sum, row) => sum + row[measure.value], 0),
);
const format = (n: number) => n.toLocaleString("ko-KR");

// 사전 가입부터 최종 화면 배포까지 일별 방문 횟수. 마지막 날은 일부 시간만 집계했다.
const visits = [523, 902, 1207, 5701, 4969, 62];
const peak = Math.max(...visits);
const visitTotal = visits.reduce((sum, value) => sum + value, 0);
const open = ref(false);
const trigger = ref<HTMLButtonElement>();
const report = ref<HTMLElement>();

// 긴 보고서를 하단에서 접어도 원래 버튼을 놓치지 않게 한다.
async function fold() {
  open.value = false;
  await nextTick();
  trigger.value?.focus({ preventScroll: true });
  report.value?.scrollIntoView({ block: "center" });
}

// 데모 검토용 딥링크. 기본 홈에서는 접힌 상태로 둔다.
onMounted(async () => {
  if (!import.meta.env.DEV || location.hash !== "#results") return;
  open.value = true;
  await nextTick();
  await document.fonts.ready;
  report.value?.scrollIntoView({ block: "start" });
});
</script>

<template>
  <section ref="report" id="results" aria-labelledby="results-title">
    <div class="lead">
      <div>
        <h2 id="results-title">숫자로 돌아보는 학생총회</h2>
        <p>함께 만들어 주신 소중한 결과를 기록했습니다.</p>
      </div>
      <button
        ref="trigger"
        class="report-toggle"
        :aria-expanded="open"
        aria-controls="results-body"
        @click="open = !open"
      >
        <ChartColumn :size="18" aria-hidden="true" />
        운영 결과 보고서 {{ open ? "접기" : "보기" }}
        <ChevronUp v-if="open" :size="16" aria-hidden="true" />
        <ChevronDown v-else :size="16" aria-hidden="true" />
      </button>
    </div>
    <article v-show="open" id="results-body">
      <div class="intro-line">
        <p>
          동문 <strong>135명</strong>의 후원으로<br />후배
          <strong>233명</strong>이 참석 비용을 지원받았습니다.
        </p>
        <p class="report-note">신청자 235명 중 99.1%가 지원받았습니다.</p>
      </div>
      <div class="columns">
        <section aria-labelledby="cost-title">
          <div class="row">
            <h3 id="cost-title">항목별 지원 내역</h3>
            <div class="units" role="group" aria-label="지원 내역 표시 기준">
              <button
                :aria-pressed="measure === 'amount'"
                @click="measure = 'amount'"
              >
                금액
              </button>
              <button
                :aria-pressed="measure === 'count'"
                @click="measure = 'count'"
              >
                건수
              </button>
            </div>
          </div>
          <dl>
            <div v-for="item in expenses" :key="item.label" class="cost">
              <dt>{{ item.label }}</dt>
              <dd>{{ format(item[measure]) }}{{ unit }}</dd>
              <dd aria-hidden="true" class="track">
                <i :style="{ width: (100 * item[measure]) / total + '%' }"></i>
              </dd>
            </div>
          </dl>
          <div class="sum row" aria-live="polite">
            <span>합계</span><b>{{ format(total) }}{{ unit }}</b>
          </div>
        </section>
        <section aria-labelledby="time-title">
          <h3 id="time-title">신청부터 송금 표시까지</h3>
          <p class="big">3분 46초 <span>중앙값</span></p>
          <p>신청 후 후원자가 송금을 마쳤다고 표시하기까지 걸린 시간입니다.</p>
          <p class="time-detail">
            시간 기록이 있는 404건 중 <strong>239건</strong>은 5분 이내에,
            <strong>351건</strong>은 30분 이내에 송금 완료 표시가 남았습니다.
          </p>
          <p class="report-note">
            분할 후원은 마지막 송금 완료 표시를 기준으로 집계했습니다. 실제 입금
            시각과 다를 수 있습니다.
          </p>
        </section>
      </div>
      <section class="visits" aria-labelledby="visits-title">
        <div>
          <h3 id="visits-title">서비스 방문 기록</h3>
          <p class="big">{{ format(visitTotal) }}회</p>
          <p>총회 당일인 12월 27일에 방문이 가장 많았습니다.</p>
        </div>
        <ol aria-label="12월 일별 방문 횟수">
          <li
            v-for="(value, i) in visits"
            :key="i"
            :class="{ peak: value === peak }"
          >
            <b>{{ format(value) }}<span class="sr-only">회</span></b>
            <i
              aria-hidden="true"
              :style="{ height: (100 * value) / peak + 'px' }"
            ></i>
            <span>{{ 24 + i }}일</span>
          </li>
        </ol>
      </section>
      <p class="report-note">
        방문 횟수는 12월 24일 0시부터 29일 0시 30분 40초까지 집계했으며, 사전
        가입 기간의 방문과 재방문, 시험 접속을 포함합니다.
      </p>
      <div class="tail">
        <small>2026년 12월 30일 집계 기준</small>
        <button @click="fold">보고서 접기 <ChevronUp :size="16" /></button>
      </div>
    </article>
  </section>
</template>

<style scoped>
/* 홈 보고서는 신청서에 쓰이는 공통 section 테두리와 여백을 사용하지 않는다. */
section {
  display: block;
  padding: 0;
  border: 0;
  border-radius: 0;
}
section p {
  font-size: inherit;
}
#results {
  scroll-margin-top: 18px;
  border-bottom: 1px solid var(--line);
  font-variant-numeric: tabular-nums;
}
.lead,
.row,
.tail {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.lead {
  padding: 28px 0;
}
.lead h2 {
  font-size: 22px;
  color: var(--ku);
}
.lead p {
  margin-top: 5px;
  font-size: 15px;
}
.report-toggle {
  color: var(--ku);
  border-color: var(--ku);
}
.report-toggle:hover,
.units button[aria-pressed="true"] {
  background: var(--ku);
  color: var(--paper);
}
article {
  border-top: 1px solid var(--line);
  line-height: 1.7;
  font-size: 15px;
}
.intro-line {
  padding: 32px 0;
  text-align: center;
}
.intro-line p:first-child {
  font-size: clamp(18px, 2.3vw, 24px);
  font-weight: 700;
  letter-spacing: -0.045em;
  line-height: 1.6;
}
strong,
.big,
.sum b {
  color: var(--ku);
  font-weight: 800;
}
.report-note,
small {
  color: #635b53;
  font-size: 13px;
}
.report-note {
  margin-top: 12px;
}
h3 {
  font-size: 18px;
  margin: 0;
  color: var(--ink);
}
.columns,
.visits {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding-block: 28px;
  border-block: 1px solid var(--line);
}
.columns > section:first-child {
  padding-right: 32px;
}
.columns > section + section {
  border-left: 1px solid var(--line);
  padding-left: 32px;
}
.units {
  display: flex;
}
.units button {
  min-height: 36px;
  padding: 3px 11px;
  font-size: 14px;
  border-color: var(--ku);
  color: var(--ku);
}
.units button:first-child {
  border-radius: 4px 0 0 4px;
}
.units button + button {
  border-left: none;
  border-radius: 0 4px 4px 0;
}
.cost {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  margin-top: 14px;
  gap: 4px;
}
.cost dd {
  font-weight: 700;
}
.track {
  grid-column: span 2;
  height: 6px;
  background: #eae4da;
}
i {
  display: block;
  background: var(--ku);
}
.track i {
  height: 100%;
}
.sum {
  margin-top: 16px;
  font-weight: 700;
}
.sum b {
  font-size: 19px;
}
.big {
  font-size: 30px;
  letter-spacing: -0.045em;
  margin: 8px 0;
  line-height: 1.4;
}
.big span {
  font-size: 14px;
}
.time-detail {
  margin-top: 16px;
}
.visits {
  grid-template-columns: 2fr 3fr;
  gap: 16px;
  align-items: center;
  border-top: 0;
}
ol {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
  text-align: center;
  font-size: 14px;
}
li {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}
li i {
  width: 55%;
  min-height: 2px;
  background: #ad9381;
}
.peak {
  color: var(--ku);
  font-weight: 800;
}
.peak i {
  background: var(--ku);
}
.tail {
  margin: 12px 0;
}
.tail button {
  color: var(--ku);
  padding: 4px 0;
  font-size: 14px;
  border: 0;
}
@media (max-width: 740px) {
  .lead {
    display: grid;
    text-align: center;
    gap: 16px;
    justify-content: stretch;
    padding: 22px 0;
  }
  .lead h2 {
    font-size: 20px;
  }
  .lead p {
    font-size: 14px;
  }
  .columns,
  .visits {
    display: block;
    padding-block: 22px;
  }
  .columns > section:first-child {
    padding-right: 0;
  }
  .columns > section + section {
    padding: 22px 0 0;
    margin-top: 22px;
    border-left: none;
    border-top: 1px solid var(--line);
  }
  ol {
    margin-top: 22px;
    font-size: 12px;
  }
  .intro-line {
    padding-block: 22px;
  }
  .tail small {
    font-size: 12px;
  }
}
</style>
