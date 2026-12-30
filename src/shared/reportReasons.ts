// 신청 신고의 사유 코드와 표시 문구를 공유한다.
export const reportReasons: Record<string, string> = {
  amount: "증빙과 신청 금액이 맞지 않아요",
  repeat: "중복 신청이 의심돼요",
  route: "증빙과 이용 내역이 달라요",
  travel_date: "실제 이용일이 12월 26~28일을 벗어나요",
  other: "기타",
};
