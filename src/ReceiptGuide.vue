<template>
  <div class="receipt-guide">
    <h3>영수증 인정 기준 <small>한국 시간</small></h3>
    <dl>
      <div>
        <dt>택시 · 시내버스 · 지하철</dt>
        <dd>영수증 발급일 <b>12월 26일~28일</b></dd>
      </div>
      <div>
        <dt>기차 · 고속버스 · 비행기</dt>
        <dd>결제 시각 <b>12월 23일 오후 8시</b>부터</dd>
      </div>
    </dl>
    <p>
      승차권과 항공권은 결제일을 입력합니다. 23일에 결제한 표는 결제 시각도
      보여야 합니다.
    </p>
    <p>
      <b>이용 완료 내역, 날짜, 구간, 실결제액</b>이 보이도록 교통편별로 한 장씩
      제출합니다. 자료가 여러 장이면 한 장으로 합칩니다. 편도당 최대 3장까지
      가능합니다.
    </p>
    <p>
      승인번호, 승차권번호, 거래번호 중 하나가 보이면 자동 심사에 도움이 됩니다.
      번호가 없는 영수증은 운영자가 확인합니다.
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
