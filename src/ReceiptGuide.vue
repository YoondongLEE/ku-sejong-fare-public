<script setup lang="ts">
import { travelWindow } from "./travel";
</script>
<template>
  <div class="receipt-guide">
    <h3>교통비 지원 기준 <small>한국 시간</small></h3>
    <dl>
      <div>
        <dt>택시 · 시내버스 · 지하철</dt>
        <dd>
          이용일과 영수증 발급일 <b>{{ travelWindow }}</b>
        </dd>
      </div>
      <div>
        <dt>기차 · 고속버스 · 비행기</dt>
        <dd>
          실제 탑승일 <b>{{ travelWindow }}</b>
        </dd>
        <dd>결제 시각 <b>12월 23일 오후 8시</b>부터</dd>
      </div>
    </dl>
    <p>
      예를 들어 23일 오후 8시에 결제하고 26일에 탄 기차는 신청할 수 있습니다.
      23일에 결제한 표는 결제 시각도 보여 주세요.
    </p>
    <p>
      <b>실제 이용일, 이용 완료 내역, 구간, 실결제액</b>이 보이도록 교통편별로
      한 장씩 제출합니다. 자료가 여러 장이면 한 장으로 합칩니다. 편도당 최대
      3장까지 가능합니다.
    </p>
    <p>
      택시는 결제자만 신청할 수 있습니다. 예약만 한 표와 취소·환불된 금액은
      제외합니다.
    </p>
  </div>
</template>

<style scoped>
.receipt-guide {
  display: grid;
  gap: 10px;
}
h3 small {
  font-weight: 500;
  margin-left: 4px;
  font-size: 13px;
}
dl {
  background: var(--paper);
  padding: 0 15px;
}
dl div {
  padding: 12px 0;
  font-size: 15px;
  line-height: 1.6;
}
dl div + div {
  border-top: 1px solid var(--line);
}
dt {
  font-weight: 650;
}
dd b {
  color: var(--ku);
  white-space: nowrap;
}
</style>
