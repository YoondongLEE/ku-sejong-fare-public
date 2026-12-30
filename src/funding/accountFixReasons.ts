// 계좌 수정 요청의 사유 코드와 사용자에게 보일 설명을 연결한다.
export const accountFixReasons: Record<string, string> = {
  number: "계좌번호 오류",
  bank: "은행명 오류",
  holder: "예금주 불일치",
  missing: "계좌 정보가 보이지 않음",
};
