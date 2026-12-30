<!-- 교통편별 영수증과 식비·숙박비 입력을 구분하고 부모의 신청 상태를 편집한다. -->
<script setup lang="ts">
import type { ExpenseItems } from "./useExpenseItems";
import { dateLabel, usesTravelWindow } from "./travel";
import Upload from "../shared/Upload.vue";
import ReceiptGuide from "./ReceiptGuide.vue";
import WonInput from "../shared/WonInput.vue";
const props = defineProps<{ items: ExpenseItems }>();
const { category, isExpense, legs, expense, today, leg, changeMethod } =
  props.items;
</script>
<template>
  <section v-if="!isExpense">
    <ReceiptGuide />
  </section>
  <section v-if="isExpense" :key="expense.id">
    <h2>{{ category }} 이용 내역</h2>
    <label
      >{{ dateLabel(category)
      }}<input type="date" required v-model="expense.date"
    /></label>
    <label
      >이용 내용<input
        required
        minlength="2"
        maxlength="80"
        v-model.trim="expense.route"
        :placeholder="
          category === '식비' ? '예) 총회 후 저녁 식사' : '예) 막차 종료로 1박'
        "
    /></label>
    <small
      >매칭 대기 중 졸업생이 볼 수 있습니다. 숙소 이름·주소·객실 번호 등은 적지
      마세요.</small
    >
    <label
      >본인 부담액 (원)<WonInput
        :max="99999999"
        v-model="expense.won"
        placeholder="직접 부담한 금액"
    /></label>
    <b>{{ category }} 영수증 첨부</b>
    <p>
      {{ category === "식비" ? "식사일" : "숙박일" }}과 이용 내역, 결제 금액이
      보이게 올려 주세요. 이름, 연락처, 상세 주소, 객실 번호, 카드·계좌번호,
      예약 번호와 QR·바코드는 가려 주세요.
    </p>
    <Upload v-model="expense.photo" />
  </section>
  <template v-else
    ><section v-for="(l, i) in legs" :key="l.id">
      <div class="between">
        <h2>교통편 {{ i + 1 }}</h2>
        <button v-if="legs.length > 1" type="button" @click="legs.splice(i, 1)">
          삭제
        </button>
      </div>
      <label
        >교통수단<select :value="l.method" @change="changeMethod(l, $event)">
          <option
            v-for="t in [
              '기차',
              '고속버스',
              '비행기',
              '시내버스',
              '지하철',
              '택시',
              '자차',
            ]"
          >
            {{ t }}
          </option>
        </select></label
      >
      <label v-if="l.method === '택시'">
        택시 탑승 인원 (명)
        <input
          v-model.number="l.passengers"
          type="number"
          inputmode="numeric"
          min="1"
          max="99"
          step="1"
          placeholder="예) 3"
          required
        />
        <small
          >본인을 포함하고 기사님은 제외해 주세요. 혼자 탔다면 1명입니다.</small
        >
      </label>
      <label
        >{{ dateLabel(l.method) }}
        <input
          type="date"
          v-model="l.date"
          required
          :min="usesTravelWindow(l.method) ? '2026-12-26' : '2026-12-23'"
          :max="
            usesTravelWindow(l.method) && today > '2026-12-28'
              ? '2026-12-28'
              : today
          "
        />
      </label>
      <label v-if="!usesTravelWindow(l.method) && l.date === '2026-12-23'"
        >결제 시각 (한국 시간 20시부터)
        <input type="time" required v-model="l.time" min="20:00" />
      </label>
      <label
        >이용 구간<input
          v-model.trim="l.route"
          :placeholder="
            l.method === '자차'
              ? '서울 강남구 → 세종캠퍼스'
              : '서울역 → 조치원역'
          "
          required
          minlength="2"
          maxlength="80"
      /></label>
      <div v-if="l.method === '자차'" class="note">
        <b>이 구간에서 사용한 주유비만 입력해 주세요.</b>
        <p>이동 거리(km) ÷ 차량 연비(km/L) × 주유 단가(원/L)</p>
        <p>
          예를 들어 120km를 연비 12km/L인 차로 이동하고 리터당 1,700원에
          주유했다면 실결제액은 17,000원입니다.
        </p>
      </div>
      <label>실결제액 (원)<WonInput v-model="l.won" :max="99999999" /></label>
      <template v-if="l.method === '자차'">
        <b>내비게이션 주행 이력 첨부</b>
        <p>
          운행일과 출발지·도착지, 이동 거리가 보이는 주행 완료 화면을 올려
          주세요. 집 주소, 차량 번호 등은 가려 주세요.
        </p>
      </template>
      <b v-else>실제 이용일·이용 완료 내역·구간·실결제액이 보이는 증빙</b>
      <Upload
        :key="l.method === '자차' ? 'drive' : 'receipt'"
        v-model="l.photo"
      />
    </section>
    <button
      v-if="legs.length < 3"
      type="button"
      @click="legs.push(leg(legs.length))"
    >
      ＋ 교통편 추가 ({{ legs.length }}/3)
    </button></template
  >
</template>
