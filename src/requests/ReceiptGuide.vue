<!-- 지원 항목에 따라 영수증에서 확인할 정보를 안내한다. -->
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
      <div>
        <dt>자차</dt>
        <dd>
          실제 운행일 <b>{{ travelWindow }}</b>
        </dd>
        <dd>
          운행일·구간·이동 거리가 보이는 내비게이션 주행 이력을 첨부하세요.
        </dd>
        <dd>
          해당 구간의 주유비를 계산해 실결제액에 입력하세요. 졸업생이 주행
          이력과 신청 금액을 보고 후원 여부를 결정합니다.
        </dd>
      </div>
    </dl>
    <p>
      예를 들어 23일 오후 8시에 결제하고 26일에 탄 기차는 신청할 수 있습니다.
      23일에 결제한 표는 결제 시각도 보여 주세요.
    </p>
    <p>
      자차 외 교통편은 <b>실제 이용일, 이용 완료 내역, 구간, 실결제액</b>이
      보이는 영수증을 첨부하세요. 증빙은 교통편당 한 장씩, 편도당 최대
      3장입니다. 자료가 여러 장이면 한 장으로 합쳐 주세요.
    </p>
    <p>
      택시 전액 신청은 결제자만 가능합니다. 본인을 포함한 탑승 인원과 영수증의
      실결제액을 입력하세요. 예약만 한 표와 취소·환불된 금액은 제외합니다.
    </p>
    <p>
      결제자가 한 번만 신청해 주세요. 한 건을 여러 선배가 나눠 후원할 수
      있습니다.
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
