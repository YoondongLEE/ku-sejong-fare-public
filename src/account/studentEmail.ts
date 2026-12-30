// 학교 메일 형식과 학적 인증 제출 자격을 화면과 서버에서 공통으로 검사한다.

// 재학생 가입용 메일 도메인을 확인한다.
export function isStudentEmail(email: string): boolean {
  return /^[^@\s]+@korea\.ac\.kr$/i.test(email);
}

// 학교 주소는 신규 학생 가입의 조건이다. 가입 유형과 학적 승인은 따로 저장한다.
// 기존 학생 프로필의 증빙 제출 경로에만 Gmail 예외가 있다. 가입 판정에 재사용하지 않는다.
export function canSubmitStudentProof(
  email: string,
  storedRole: unknown,
): boolean {
  return (
    storedRole === "student" &&
    (isStudentEmail(email) || /^[^@\s]+@gmail\.com$/i.test(email))
  );
}
