# 소스코드 안내

![비용 신청, 분할 후원, 총회 이야기의 Vue 화면과 서버 처리 파일, 검증 코드를 읽는 순서](../docs/overview/code.png)

[프로젝트 소개](../README.md) · [화면과 판독](#화면과-판독) · [서버와 데이터](#서버와-데이터) · [테스트](#테스트) · [실행과 배포](#실행과-배포) · [문서와 이미지](#문서와-이미지)

## 기능별 시작점

[main.ts](main.ts)가 앱을 시작하고 [App.vue](App.vue)가 현재 세션과 주소에 맞는 화면을 엽니다. [api.ts](api.ts)는 로컬 데모 요청과 운영 API 호출을 구분합니다. 운영 요청은 [handler.ts](../supabase/functions/fare/handler.ts)에서 권한을 확인한 뒤 작업별 처리기로 넘어갑니다.

| 확인할 동작 | 화면과 상태 | 관련 처리 | 검사 |
| --- | --- | --- | --- |
| 회원가입과 이메일 인증 | [가입 폼](app/AccountForms.vue) | [학교 메일 판별](account/studentEmail.ts) | [회원 자격](../tests/member.test.mjs) |
| 학적 증빙 심사 | [증빙 제출](requests/Submit.vue) | [판독 작업](../supabase/functions/fare/scan.ts) · [학적 대조](screening/academicRecord.ts) | [판독 규칙](../tests/screen.test.mjs) |
| 교통비·식비·숙박비 | [비용 항목](requests/ExpenseFields.vue) | [신청 입력 검사](../supabase/functions/fare/requestInput.ts) | [신청 화면](../tests/expenses-ui.mjs) |
| 전액·분할 후원 | [금액 입력](funding/FundingAmount.vue) · [예약](funding/useRecordActions.ts) | [예약과 잔액](../supabase/migrations/202612240041_shared_funding.sql) | [분할 후원](../tests/funding.test.mjs) |
| 송금 오류 신고 | [신고 상세](admin/ReportDetails.vue) | [열람 권한](../supabase/functions/fare/adminReview.ts) | [신고 계좌](../tests/dispute-account.test.mjs) |
| 방명록 쪽 나누기 | [방명록](community/Guestbook.vue) | [높이 계산](community/guestbookPages.ts) | [페이지 이동](../tests/guestbook-pages.mjs) |
| 총회 사진 게시 | [앨범](community/Stories.vue) | [파일 공개와 삭제](../supabase/functions/fare/stories.ts) | [게시 API](../tests/story-edge.ts) |
| 신청 마감과 종료 화면 | [홈](home/Home.vue) · [종료 화면](home/ClosingHome.vue) | [마감 판단](home/deadlines.ts) | [시각 경계](../tests/cutoff.test.mjs) |

아래에서 폴더를 펼치고 파일명을 누르면 해당 코드를 볼 수 있습니다. 경로는 저장소 최상위 기준입니다.

## 화면과 판독

`.vue`는 화면과 사용자 입력을 담당하고, `use`로 시작하는 파일은 화면에서 쓰는 상태와 동작을 관리합니다. [screen.ts](screen.ts)는 화면과 서버가 공유하는 증빙 판독 함수의 진입점입니다.

<details>
<summary><strong>src/</strong> · 앱 시작, 공통 데이터와 API 연결</summary>

| 파일 | 역할 |
| --- | --- |
| [App.vue](App.vue) | 공통 헤더와 메뉴를 유지하고 인증과 경로에 맞는 화면 한 곳에 상태를 전달한다. |
| [README.md](README.md) | 기능별 진입점과 폴더별 파일 안내 |
| [api.ts](api.ts) | 인증 상태와 API 호출 형식을 공유하되 로컬 데모와 운영 인증을 구분한다. |
| [main.ts](main.ts) | 공통 글꼴과 라우터를 초기화하고 화면 이동 시 스크롤 위치를 정한다. |
| [models.ts](models.ts) | 목록에서 공통으로 사용하는 값과 예약 한 건에만 속하는 계좌 열람 결과를 분리한다. |
| [screen.ts](screen.ts) | 학적·영수증의 1차 판독과 재판독 함수를 한곳에서 제공한다. |
| [style.css](style.css) | 공통 규칙 뒤에 화면 너비별 덮어쓰기를 유지한다. |

</details>

<details>
<summary><strong>src/app/</strong> · 세션, 메뉴 이동과 데이터 갱신</summary>

| 파일 | 역할 |
| --- | --- |
| [AccountForms.vue](app/AccountForms.vue) | 로그인·가입·메일 인증·관리자 추가 인증을 현재 세션에 연결한다. |
| [useActions.ts](app/useActions.ts) | 화면에서 발생한 작업을 서버에 전달하고 완료 시점에 경로와 목록을 갱신한다. |
| [useNavigation.ts](app/useNavigation.ts) | 주소와 사용자 역할로 표시할 화면, 메뉴와 복귀 경로를 결정한다. |
| [useRefresh.ts](app/useRefresh.ts) | 수동 새로고침과 시간·탭 전환에 따른 갱신의 수명을 관리한다. |
| [useScheduleRefresh.ts](app/useScheduleRefresh.ts) | 접수와 후원 마감 경계에서 최신 서버 상태를 다시 조회한다. |
| [useSession.ts](app/useSession.ts) | 계정 변경과 비동기 응답이 엇갈려도 현재 세션의 정보만 유지한다. |

</details>

<details>
<summary><strong>src/account/</strong> · 가입 유형, 이메일과 학적 인증 안내</summary>

| 파일 | 역할 |
| --- | --- |
| [AccountNotice.vue](account/AccountNotice.vue) | 본인 확인을 마친 경우에만 계정별 안내를 표시하고 닫을 때 입력값을 지운다. |
| [CertificateGuide.vue](account/CertificateGuide.vue) | 신청자가 학적 증빙에 남겨야 할 항목을 예시 화면으로 안내한다. |
| [EmailVerificationGuide.vue](account/EmailVerificationGuide.vue) | 인증 메일을 찾는 순서와 스팸함 확인 방법을 안내한다. |
| [RolePicker.vue](account/RolePicker.vue) | 가입 유형을 선택하고 해당 유형에 필요한 가입 조건을 안내한다. |
| [VerificationPrivacy.vue](account/VerificationPrivacy.vue) | 학적 증빙 처리에 관한 상세 안내를 별도 창에서 보여 준다. |
| [studentEmail.ts](account/studentEmail.ts) | 학교 메일 형식과 학적 인증 제출 자격을 화면과 서버에서 공통으로 검사한다. |

</details>

<details>
<summary><strong>src/requests/</strong> · 비용 신청서, 영수증 입력과 동의</summary>

| 파일 | 역할 |
| --- | --- |
| [DisputeConsent.vue](requests/DisputeConsent.vue) | 신고 처리용 계좌 보관에 관한 안내와 동의 입력을 함께 표시한다. |
| [ExpenseFields.vue](requests/ExpenseFields.vue) | 교통편별 영수증과 식비·숙박비 입력을 구분하고 부모의 신청 상태를 편집한다. |
| [ReceiptGuide.vue](requests/ReceiptGuide.vue) | 지원 항목에 따라 영수증에서 확인할 정보를 안내한다. |
| [RefundTerms.vue](requests/RefundTerms.vue) | 신청 전에 확인할 반환 조건을 서버가 제공한 문안으로 표시한다. |
| [Submit.vue](requests/Submit.vue) | 학적 인증과 지원 신청의 필수 항목을 검증하고 제출 자료를 구성한다. |
| [TaxiProgress.vue](requests/TaxiProgress.vue) | 택시비 나눠 신청한 건의 참여 상태와 신청자별 안내를 표시한다. |
| [travel.ts](requests/travel.ts) | 이동 수단에 따라 영수증 발급일과 결제일을 구분한다. |
| [useExpenseItems.ts](requests/useExpenseItems.ts) | 교통편 또는 식비·숙박비를 선택할 때 증빙과 동의의 연결을 유지한다. |

</details>

<details>
<summary><strong>src/funding/</strong> · 후원 예약, 송금, 계좌 수정과 감사 인사</summary>

| 파일 | 역할 |
| --- | --- |
| [AccountCorrection.vue](funding/AccountCorrection.vue) | 계좌 수정 요청과 신청자의 재등록을 구분하고 최신 동의 상태를 함께 제출한다. |
| [ConfirmTransfer.vue](funding/ConfirmTransfer.vue) | 실제 이체 금액을 확인한 후에만 송금 완료 이벤트를 보낸다. |
| [DisputeAccount.vue](funding/DisputeAccount.vue) | 신고 건의 계좌를 요청할 때만 조회하고 화면에서 벗어나면 숨긴다. |
| [FundingAmount.vue](funding/FundingAmount.vue) | 후원자가 전액 또는 일부 금액을 선택할 때 남은 한도를 표시한다. |
| [OfferProof.vue](funding/OfferProof.vue) | 후원자가 증빙을 요청할 때만 열고 닫을 때 미리보기를 해제한다. |
| [PostNotes.vue](funding/PostNotes.vue) | 작성자가 공개한 후원 정보와 응원 문구를 표시한다. |
| [Records.vue](funding/Records.vue) | 역할과 신청 상태에 따라 예약·송금·신고·감사 인사 동작을 연결한다. |
| [RequestReport.vue](funding/RequestReport.vue) | 신청 내역의 문제를 정해진 사유로 신고한다. |
| [SponsorInfo.vue](funding/SponsorInfo.vue) | 후원자의 공개 범위와 응원 글을 편집하거나 공개를 철회한다. |
| [ThanksNote.vue](funding/ThanksNote.vue) | 지원을 받은 신청자가 남긴 감사 인사를 작성하거나 삭제한다. |
| [TransferAmount.vue](funding/TransferAmount.vue) | 해당 예약에서 실제로 송금할 금액을 강조한다. |
| [TransferPanel.vue](funding/TransferPanel.vue) | 계좌 열람 여부와 예약 상태에 따라 후원자가 할 수 있는 다음 작업을 보여 준다. |
| [accountFixReasons.ts](funding/accountFixReasons.ts) | 계좌 수정 요청의 사유 코드와 사용자에게 보일 설명을 연결한다. |
| [useRecordActions.ts](funding/useRecordActions.ts) | 목록의 예약·취소·송금 동작은 화면에 표시된 버전과 잔액을 함께 전송한다. |
| [useRecordList.ts](funding/useRecordList.ts) | 현재 역할에 맞는 신청 목록과 후원 예약의 남은 시간을 계산한다. |

</details>

<details>
<summary><strong>src/admin/</strong> · 운영자 심사, 신고와 송금 상태</summary>

| 파일 | 역할 |
| --- | --- |
| [Admin.vue](admin/Admin.vue) | 증빙을 열람한 뒤 학적 심사, 신청 신고, 송금 분쟁을 각각 처리한다. |
| [AdminControls.vue](admin/AdminControls.vue) | 운영 상태와 자동 심사 설정을 표시하고 변경 요청은 상위 화면에 위임한다. |
| [AutoReview.vue](admin/AutoReview.vue) | 운영자가 시작한 자동 심사에서 대기 중인 학적 증빙을 순서대로 확인한다. |
| [ReportDetails.vue](admin/ReportDetails.vue) | 검토 중인 신고의 신청서와 연락처를 표시하며 계좌 열람은 별도 흐름으로 분리한다. |
| [types.ts](admin/types.ts) | 운영자 응답에서만 제공되는 필드 |
| [useProofReview.ts](admin/useProofReview.ts) | 증빙 열람과 직접 심사를 연결한다. |
| [useReviewQueue.ts](admin/useReviewQueue.ts) | 관리자 탭별 대상, 경과 시간과 판독기 상태를 같은 조회 결과에서 계산한다. |

</details>

<details>
<summary><strong>src/home/</strong> · 홈 통계, 일정과 종료 화면</summary>

| 파일 | 역할 |
| --- | --- |
| [ClosedActions.vue](home/ClosedActions.vue) | 마감 범위에 따라 신청과 후원 버튼을 안내 창 또는 기존 경로에 연결한다. |
| [ClosingHome.vue](home/ClosingHome.vue) | 전체 마감 후에도 공개 통계와 대화를 볼 수 있도록 감사 편지를 별도로 펼친다. |
| [Home.vue](home/Home.vue) | 접수 상태에 맞는 주요 동작과 공개 통계를 같은 일정 기준으로 보여 준다. |
| [HomeEntries.vue](home/HomeEntries.vue) | 공개 가능한 신청·후원 정보만 목록 또는 완료 대화로 표시한다. |
| [HomeHelp.vue](home/HomeHelp.vue) | 홈에서 신청·후원 기간과 상세 이용 안내로 가는 경로를 제공한다. |
| [HomeLists.vue](home/HomeLists.vue) | 홈 요약과 전체 보기에서 같은 신청 목록을 공유한다. |
| [AssemblyResults.vue](home/AssemblyResults.vue) | 종료 홈에서 보고서를 펼치고 지원 금액과 건수, 일별 방문 추이를 보여 준다. |
| [ServiceCredits.vue](home/ServiceCredits.vue) | 전체 마감 화면에 제작자 연락처와 외부 자료의 권리 안내를 표시한다. |
| [brush.ts](home/brush.ts) | 붓글씨 좌표를 보간해 획의 굵기와 진행 속도를 캔버스에 반영한다. |
| [deadlines.ts](home/deadlines.ts) | 서버 응답과 현재 시각으로 신청·후원 가능 여부를 판단한다. |
| [picketStrokes.ts](home/picketStrokes.ts) | 붓글씨 애니메이션의 글자별 획 좌표와 굵기 데이터다. |
| [usePublicHome.ts](home/usePublicHome.ts) | 홈 화면과 메뉴에 적용할 일정과 데모 전용 주소를 구성한다. |

</details>

<details>
<summary><strong>src/community/</strong> · 선후배 대화, 방명록, 총회 이야기와 카풀</summary>

| 파일 | 역할 |
| --- | --- |
| [AssemblyGallery.vue](community/AssemblyGallery.vue) | 총회 포스터와 붓글씨 재생을 관리하며 사용자의 동작 줄이기 설정을 따른다. |
| [Carpool.vue](community/Carpool.vue) | 카풀 모집 글의 조회, 작성, 삭제와 외부 대화방 연결을 담당한다. |
| [CompletedThread.vue](community/CompletedThread.vue) | 신청 글과 후원자별 응원, 후배의 감사를 한 신청의 대화로 보여 준다. |
| [Guestbook.vue](community/Guestbook.vue) | 응원 글을 후원 횟수와 공개 정보 순으로 정렬한 뒤 실제 지면 높이에 맞춰 나눈다. |
| [GuestbookEntry.vue](community/GuestbookEntry.vue) | 한 후원자의 공개 정보와 여러 메시지를 책의 한 칸에 배치한다. |
| [Stories.vue](community/Stories.vue) | 홈 미리보기와 전체 앨범의 목록, 사진 탐색, 게시물 작성을 담당한다. |
| [demoStories.ts](community/demoStories.ts) | 데모에서만 사용하는 앨범과 가상 게시물 변경을 관리한다. |
| [guestbookPages.ts](community/guestbookPages.ts) | 실제 렌더링 높이를 기준으로 긴 메시지를 이어 붙이며 쪽을 나눈다. |
| [useStorySource.ts](community/useStorySource.ts) | 데모 게시물과 서버 게시물을 같은 앨범 형식으로 변환한다. |

</details>

<details>
<summary><strong>src/screening/</strong> · 증빙 유형별 판독과 신뢰도 비교</summary>

| 파일 | 역할 |
| --- | --- |
| [academicRecord.ts](screening/academicRecord.ts) | KUPID의 화면 배치에 따라 일반 판독과 전용 판독을 선택한다. |
| [certificate.ts](screening/certificate.ts) | 신청자의 증빙 종류를 먼저 확인하고, KUPID 화면과 증명서 양식을 별도로 검사한다. |
| [departments.ts](screening/departments.ts) | 학부와 전공명을 비교할 때만 표기 차이를 허용한다. |
| [gradeFields.ts](screening/gradeFields.ts) | 한 문서에서 확보한 학적 필드와 점수의 공통 형식을 정의한다. |
| [gradeName.ts](screening/gradeName.ts) | 판독된 이름과 원본의 보조 근거를 대조한다. |
| [gradeNumber.ts](screening/gradeNumber.ts) | 학번 후보가 서로 다를 때 원본 행과 신뢰도를 대조한다. |
| [gradeRecord.ts](screening/gradeRecord.ts) | 학년 옆 상태와 해당 학생의 기본정보가 같은 블록에 있을 때의 판독 경로다. |
| [layouts.ts](screening/layouts.ts) | 잘린 화면과 긴 캡처의 판독을 구분한다. |
| [primary.ts](screening/primary.ts) | 1차 판독은 중복·충돌을 먼저 걸러 낸 뒤 학적, 현장 사진, 영수증으로 나눈다. |
| [profile.ts](screening/profile.ts) | KUPID 학적 화면에서 이름·학번·학적 상태와 과정이 속한 행을 구별한다. |
| [reader.ts](screening/reader.ts) | 로컬 한국어 인식 엔진을 준비하고 읽기가 끝나면 호출자가 종료할 수 있게 한다. |
| [readings.ts](screening/readings.ts) | 모든 판독 경로가 같은 점수 기준과 글자별 신뢰도 계산을 사용한다. |
| [receipts.ts](screening/receipts.ts) | 영수증에서 실제 탑승과 결제 내역을 확인하고 각 구간에 한 장씩 대응시킨다. |
| [task.ts](screening/task.ts) | 판독 함수가 증빙 유형별로 받는 입력과 반환 형식을 정의한다. |
| [vision.ts](screening/vision.ts) | 재판독 요청을 제한하고, 두 번째 결과가 기존 판독과 충돌하면 원래 검토 사유를 유지한다. |

</details>

<details>
<summary><strong>src/shared/</strong> · 여러 화면에서 쓰는 입력, 안내, 통계와 파일 처리</summary>

| 파일 | 역할 |
| --- | --- |
| [ContactLink.vue](shared/ContactLink.vue) | 문의 창구 주소를 한곳에서 관리하고 링크 문구는 호출 화면에서 정한다. |
| [Guide.vue](shared/Guide.vue) | 신청자와 후원자의 이용 절차 및 반환 조건을 안내한다. |
| [Info.vue](shared/Info.vue) | 개인정보 처리 안내와 문의·신고 화면을 경로에 맞춰 구성한다. |
| [PageTurns.vue](shared/PageTurns.vue) | 방명록에서 이동 가능한 쪽을 계산하고 선택한 위치를 부모에게 알린다. |
| [Quota.vue](shared/Quota.vue) | 업로드 저장소 사용량과 한도 조정에 필요한 확인 절차를 보여 준다. |
| [Report.vue](shared/Report.vue) | 운영 통계를 화면과 엑셀에서 동일한 집계 기준으로 제공한다. |
| [ShareNotice.vue](shared/ShareNotice.vue) | 기기 공유 기능과 직접 복사 안내에 같은 공개 주소를 쓴다. |
| [Upload.vue](shared/Upload.vue) | 파일을 업로드 규격으로 변환하고 부모에게 완성된 이미지만 전달한다. |
| [WonInput.vue](shared/WonInput.vue) | 표시할 금액에는 자릿수 구분을 적용하고 입력 모델에는 숫자를 전달한다. |
| [encodeUpload.ts](shared/encodeUpload.ts) | 브라우저에서 사진을 읽고 크기와 형식을 업로드 규격에 맞춘다. |
| [report.ts](shared/report.ts) | 통계 열 정의를 공유해 화면과 내려받는 엑셀의 값과 순서를 맞춘다. |
| [reportReasons.ts](shared/reportReasons.ts) | 신청 신고의 사유 코드와 표시 문구를 공유한다. |
| [requestNumber.ts](shared/requestNumber.ts) | 내부 신청 ID를 운영·데모 환경에 맞는 화면 표시 번호로 바꾼다. |
| [useSensitivePreview.ts](shared/useSensitivePreview.ts) | 탭 전환과 뒤로 가기 캐시 양쪽에서 민감한 미리보기를 지운다. |

</details>

<details>
<summary><strong>src/styles/</strong> · 공통 스타일과 화면별 배치</summary>

| 파일 | 역할 |
| --- | --- |
| [Admin.css](styles/Admin.css) | 검토 탭, 송금 상태와 신고 처리 버튼 |
| [Carpool.css](styles/Carpool.css) | 카풀 모집 카드와 작성 화면 |
| [DemoAccount.css](styles/DemoAccount.css) | 계좌 수정 체험의 역할 선택과 진행 상태 |
| [Guestbook.css](styles/Guestbook.css) | 방명록의 고정 지면과 모바일 한 쪽 보기 |
| [HomeLists.css](styles/HomeLists.css) | 홈 요약과 전체 목록 대화상자 |
| [ReportDetails.css](styles/ReportDetails.css) | 신청 메시지의 줄바꿈과 신고 상세 정보 |
| [Stories.css](styles/Stories.css) | 앨범 썸네일, 사진 확대와 작성 창 |
| [base.css](styles/base.css) | 색상과 기본 글자 크기, 공통 버튼, 한글 줄바꿈 |
| [controls.css](styles/controls.css) | 도움말, 새로고침, 폼과 공통 피드백 |
| [home.css](styles/home.css) | 홈 포스터, 행사 일정, 참여 인원과 지원금 통계 |
| [navigation.css](styles/navigation.css) | 헤더와 데스크톱 메뉴 |
| [responsive.css](styles/responsive.css) | 좁은 화면에서 메뉴 높이와 안전 영역을 확보한다. |

</details>

<details>
<summary><strong>src/assets/</strong> · 종료 화면의 감사 편지</summary>

| 파일 | 역할 |
| --- | --- |
| [closing-letter.txt](assets/closing-letter.txt) | 감사 편지의 대체 텍스트 |
| [hanyun-letter.webp](assets/hanyun-letter.webp) | 한윤체로 작성된 감사 편지 이미지 |

</details>

<details>
<summary><strong>src/demo/</strong> · 로컬 데모의 역할 전환과 모의 심사</summary>

| 파일 | 역할 |
| --- | --- |
| [DemoAccount.vue](demo/DemoAccount.vue) | 가상 신청자와 후원자를 전환하며 계좌 수정 과정을 재현한다. |
| [DemoSponsor.vue](demo/DemoSponsor.vue) | 데모에서 후원 상태를 바꾸는 체험용 조작부다. |
| [DemoVerification.vue](demo/DemoVerification.vue) | 역할별 학적 심사 과정을 실제 회원 정보 없이 시연한다. |

</details>

## 서버와 데이터

[Edge API 명세](../docs/API.md)에서 요청과 응답을, [DB 설계](../docs/DATABASE.md)에서 테이블 관계와 보존 정책을 확인할 수 있습니다. SQL 파일은 변경 이력 순서입니다. 뒤에서 같은 함수를 다시 정의할 수 있으므로 현재 동작을 확인할 때는 최신 정의까지 살펴보세요.

<details>
<summary><strong>supabase/functions/fare/</strong> · 인증, 권한 검사, 신청·후원 처리와 파일 관리</summary>

| 파일 | 역할 |
| --- | --- |
| [accountMail.ts](../supabase/functions/fare/accountMail.ts) | 계좌 수정 안내를 보내기 직전에 수신자와 대기 상태를 다시 확인한다. |
| [accounts.ts](../supabase/functions/fare/accounts.ts) | 후원자 열람용 계좌와 신고 확인용 계좌는 동의 버전과 열람 경로가 다르다. |
| [adminReview.ts](../supabase/functions/fare/adminReview.ts) | 운영자 검토에 필요한 정보만 제공한다. |
| [certificate.ts](../supabase/functions/fare/certificate.ts) | 학적 증빙의 JPEG 구조와 크기를 검사한다. |
| [commands.ts](../supabase/functions/fare/commands.ts) | 회원 작업별로 허용할 필드를 구성한다. |
| [database.ts](../supabase/functions/fare/database.ts) | 작업별 RPC와 서버 전용 호출을 한곳에서 관리한다. |
| [evidence.ts](../supabase/functions/fare/evidence.ts) | 신청 증빙은 R2에 저장한다. |
| [handler.ts](../supabase/functions/fare/handler.ts) | 공통 요청 검사와 권한 확인을 거친 뒤 작업별 처리기로 전달한다. |
| [identity.ts](../supabase/functions/fare/identity.ts) | Firebase 공개키 캐시는 요청 간에 재사용하고, 검증 실패 원인은 외부로 보내지 않는다. |
| [index.ts](../supabase/functions/fare/index.ts) | 서버의 HTTP 요청을 공통 처리기에 연결한다. |
| [memberView.ts](../supabase/functions/fare/memberView.ts) | 일반 회원과 운영자가 같은 경로를 쓰므로 조회 옵션과 응답을 모두 제한한다. |
| [ocr.ts](../supabase/functions/fare/ocr.ts) | 선택적 보조 판독이 실패해도 직접 검토할 수 있도록 빈 결과를 돌려준다. |
| [publicSummary.ts](../supabase/functions/fare/publicSummary.ts) | 공개 홈에 필요한 통계와 지원 기능 버전만 캐시한다. |
| [requestInput.ts](../supabase/functions/fare/requestInput.ts) | 요청 본문의 크기와 신청 항목을 검사한다. |
| [retention.ts](../supabase/functions/fare/retention.ts) | 인증 계정의 집계·정리와 신고 처리용 확인 주소 조회를 담당한다. |
| [runtime.ts](../supabase/functions/fare/runtime.ts) | 서버 환경 설정과 바이트 변환, 개인정보 보호에 사용하는 공통 함수다. |
| [scan.ts](../supabase/functions/fare/scan.ts) | 판독기의 인증과 작업 임대 상태를 확인하고 결과를 처리한다. |
| [stageEvidence.ts](../supabase/functions/fare/stageEvidence.ts) | 증빙을 검증하고 업로드한 뒤 호출자가 확정할 요청에 파일 식별자를 채운다. |
| [stories.ts](../supabase/functions/fare/stories.ts) | 사진 업로드가 끝나면 글을 공개하고 삭제 요청 시 공개부터 중지한다. |

</details>

<details>
<summary><strong>functions/api/</strong> · Cloudflare Pages의 계정 확인 API</summary>

| 파일 | 역할 |
| --- | --- |
| [account-notice.js](../functions/api/account-notice.js) | 이메일로 보낸 일회용 코드와 시도 횟수를 확인하고 본인의 계정 안내를 반환한다. |
| [visits.js](../functions/api/visits.js) | 같은 출처의 누적 방문 조회와 증가 요청을 처리한다. |

</details>

<details>
<summary><strong>services/mail/</strong> · Google Apps Script 메일 발송</summary>

| 파일 | 역할 |
| --- | --- |
| [AccountMail.gs](../services/mail/AccountMail.gs) | 계좌 수정 안내 발송 작업을 받아 처리 결과를 서버에 확인시킨다. |
| [AccountNotice.gs](../services/mail/AccountNotice.gs) | 본인 확인용 메일 요청을 검사하고 호출자에게 확인 결과만 반환한다. |

</details>

<details>
<summary><strong>services/worker/</strong> · Cloud Run 이미지 판독기와 패키지 준비</summary>

| 파일 | 역할 |
| --- | --- |
| [Dockerfile](../services/worker/Dockerfile) | OCR 엔진과 파이썬 판독 모듈을 컨테이너 이미지로 구성한다. |
| [check-profile.mjs](../services/worker/check-profile.mjs) | 로컬 판독기 이미지와 소스를 대조한 뒤 지정한 입력으로 판독 결과를 확인한다. |
| [prepare.sh](../services/worker/prepare.sh) | 판독기 배포에 쓸 소스와 Dockerfile을 셸 입력으로 출력한다. |
| [service.py](../services/worker/service.py) | 예약 작업의 인증과 판독 결과 전달을 담당한다. |

</details>

<details>
<summary><strong>services/worker/recognition/</strong> · 화면 형태별 전처리와 문자 인식</summary>

| 파일 | 역할 |
| --- | --- |
| [__init__.py](../services/worker/recognition/__init__.py) | 학적 증빙 판독용 파이썬 패키지를 선언한다. |
| [certificates.py](../services/worker/recognition/certificates.py) | 증빙 종류와 화면 비율에 따라 판독 순서와 재시도 범위를 결정한다. |
| [engine.py](../services/worker/recognition/engine.py) | Tesseract 실행과 문서의 명암·이름 행 전처리. |
| [mobile.py](../services/worker/recognition/mobile.py) | 모바일 캡처의 사진과 이름이 붙어 읽힌 경우 원본 좌표로 다시 판독한다. |
| [portal.py](../services/worker/recognition/portal.py) | 포털 학적 화면에서 한 사람의 이름·학번·상태를 같은 영역에서 확인한다. |

</details>

<details>
<summary><strong>supabase/</strong> · Edge 환경과 로컬 서비스 설정</summary>

| 파일 | 역할 |
| --- | --- |
| [.env.example](../supabase/.env.example) | 서버에서 읽는 환경 변수 예시 |
| [config.toml](../supabase/config.toml) | Supabase 프로젝트 및 함수 설정 |

</details>

<details>
<summary><strong>supabase/operations/</strong> · 운영 작업용 SQL</summary>

| 파일 | 역할 |
| --- | --- |
| [open_fare_early.sql](../supabase/operations/open_fare_early.sql) | 행사 접수 시각을 앞당기는 별도 운영 작업이다. |

</details>

<details>
<summary><strong>supabase/migrations/</strong> · PostgreSQL 스키마와 기능별 변경 이력</summary>

| 파일 | 역할 |
| --- | --- |
| [202612240001_fare.sql](../supabase/migrations/202612240001_fare.sql) | 행사, 회원, 신청, 예약 스키마와 최초 RPC |
| [202612240002_r2_guard.sql](../supabase/migrations/202612240002_r2_guard.sql) | R2 저장소 사용량과 업로드 한도 관리 |
| [202612240003_person_cap.sql](../supabase/migrations/202612240003_person_cap.sql) | 초기 개인별 지원 한도 적용 |
| [202612240004_review.sql](../supabase/migrations/202612240004_review.sql) | 증빙 심사와 행사 설정 변경 |
| [202612240005_scoped_writes.sql](../supabase/migrations/202612240005_scoped_writes.sql) | 작업별 쓰기 범위 제한 |
| [202612240006_statistics.sql](../supabase/migrations/202612240006_statistics.sql) | 운영 통계와 개인정보 정리 기준 |
| [202612240007_refund_terms.sql](../supabase/migrations/202612240007_refund_terms.sql) | 지원금 반환 조건과 동의 기록 |
| [202612240008_worker.sql](../supabase/migrations/202612240008_worker.sql) | 판독 서비스 전용 작업 대기열과 처리 권한 |
| [202612240009_alumni.sql](../supabase/migrations/202612240009_alumni.sql) | 졸업생 자격과 증빙 처리 경로 |
| [202612240010_certificates.sql](../supabase/migrations/202612240010_certificates.sql) | 학적 증명서 검토와 승인 조건 |
| [202612240011_kupid.sql](../supabase/migrations/202612240011_kupid.sql) | KUPID 학부 증빙과 학번 대조 |
| [202612240012_verified_counts.sql](../supabase/migrations/202612240012_verified_counts.sql) | 공개용 인증 인원 집계 |
| [202612240013_vision.sql](../supabase/migrations/202612240013_vision.sql) | 추가 이미지 판독의 동의와 상태 관리 |
| [202612240014_student_match.sql](../supabase/migrations/202612240014_student_match.sql) | 학번 불일치와 판독 보류 구분 |
| [202612240015_alumni_kupid.sql](../supabase/migrations/202612240015_alumni_kupid.sql) | 졸업생 KUPID 증빙 대조 |
| [202612240016_manual_kupid.sql](../supabase/migrations/202612240016_manual_kupid.sql) | 열람한 원본과 수동 심사 연결 |
| [202612240017_home_lists.sql](../supabase/migrations/202612240017_home_lists.sql) | 홈 대기·완료 목록과 요약 조회 |
| [202612240018_direct_matching.sql](../supabase/migrations/202612240018_direct_matching.sql) | 신청과 후원자의 직접 매칭 |
| [202612240019_travel_date_reports.sql](../supabase/migrations/202612240019_travel_date_reports.sql) | 이용일 표시와 증빙 신고 |
| [202612240020_email_sponsors.sql](../supabase/migrations/202612240020_email_sponsors.sql) | 메일 인증을 마친 후원자의 참여 |
| [202612240021_carpool.sql](../supabase/migrations/202612240021_carpool.sql) | 카풀 모집 글 작성과 관리 |
| [202612240022_public_carpools.sql](../supabase/migrations/202612240022_public_carpools.sql) | 공개 카풀 목록 조회 |
| [202612240023_sponsor_info.sql](../supabase/migrations/202612240023_sponsor_info.sql) | 예약별 후원자 공개 정보와 응원 메시지 |
| [202612240024_direct_transfer.sql](../supabase/migrations/202612240024_direct_transfer.sql) | 직접 이체에 필요한 신청별 동의와 계좌 처리 |
| [202612240025_cancel_request.sql](../supabase/migrations/202612240025_cancel_request.sql) | 신청 취소와 재신청 번호 구분 |
| [202612240026_private_car.sql](../supabase/migrations/202612240026_private_car.sql) | 자가용 이용일과 증빙 조건 |
| [202612240027_full_fare.sql](../supabase/migrations/202612240027_full_fare.sql) | 검증된 구간별 요금 합산 |
| [202612240028_waiting_reports.sql](../supabase/migrations/202612240028_waiting_reports.sql) | 대기 중인 신청의 신고 접수 조건 |
| [202612240029_account_correction.sql](../supabase/migrations/202612240029_account_correction.sql) | 예약을 유지하는 계좌 수정 요청 |
| [202612240030_account_mail.sql](../supabase/migrations/202612240030_account_mail.sql) | 계좌 수정 안내 메일 발송 대기열 |
| [202612240031_taxi_passengers.sql](../supabase/migrations/202612240031_taxi_passengers.sql) | 택시 탑승 인원 기록 |
| [202612240032_offer_availability.sql](../supabase/migrations/202612240032_offer_availability.sql) | 예약 불가 사유를 후원자에게 안내 |
| [202612240033_dispute_contacts.sql](../supabase/migrations/202612240033_dispute_contacts.sql) | 송금 신고에 연결된 연락 정보 조회 |
| [202612240034_dispute_account.sql](../supabase/migrations/202612240034_dispute_account.sql) | 동의한 신고용 계좌의 보관과 열람 이력 |
| [202612240035_report_applicant.sql](../supabase/migrations/202612240035_report_applicant.sql) | 신고 확인용 신청자 정보와 신청 내용 |
| [202612240036_required_dispute_consent.sql](../supabase/migrations/202612240036_required_dispute_consent.sql) | 신청·계좌 변경 시 신고용 계좌 보관 동의 확인 |
| [202612240037_taxi_split.sql](../supabase/migrations/202612240037_taxi_split.sql) | 택시 동승자의 영수증 공유와 개별 신청 |
| [202612240038_manual_duplicate.sql](../supabase/migrations/202612240038_manual_duplicate.sql) | 중복 의심 증빙의 직접 심사 조건 |
| [202612240039_repeat_requests.sql](../supabase/migrations/202612240039_repeat_requests.sql) | 같은 방향의 별도 비용 신청 허용 |
| [202612240040_expenses.sql](../supabase/migrations/202612240040_expenses.sql) | 식비와 숙박비의 독립 신청 |
| [202612240041_shared_funding.sql](../supabase/migrations/202612240041_shared_funding.sql) | 전액·분할 후원의 동의, 잔액과 예약 처리 |
| [202612240042_assembly_stories.sql](../supabase/migrations/202612240042_assembly_stories.sql) | 총회 이야기 게시물과 사진 관리 |
| [202612240043_admin_transfer_status.sql](../supabase/migrations/202612240043_admin_transfer_status.sql) | 운영자 목록의 송금 진행과 계좌 수정 상태 |
| [202612240044_admin_receive.sql](../supabase/migrations/202612240044_admin_receive.sql) | 운영자의 신고 건 입금 확인 처리 |
| [202612240045_guestbook.sql](../supabase/migrations/202612240045_guestbook.sql) | 공개 범위별 후원 횟수와 방명록 메시지 집계 |
| [202612300001_visit_total.sql](../supabase/migrations/202612300001_visit_total.sql) | 방문 합계 전용 스키마와 공개 호출 함수를 만든다. |
| [202612300002_visit_history.sql](../supabase/migrations/202612300002_visit_history.sql) | 사전 가입 기간을 포함하도록 누적값을 보정한다. |

</details>

## 테스트

프로젝트 루트에서 `npm run verify:core`로 기본 검사를 실행합니다. 실제 PostgreSQL 검사는 `npm run test:pg`, 브라우저 검사는 `npm run verify:ui`를 사용합니다. 개별 검사와 실행 조건은 [검사와 빌드](../README.md#검사와-빌드)에서 확인하세요.

<details>
<summary><strong>tests/</strong> · 검사 파일과 실행 도구</summary>

| 파일 | 역할 |
| --- | --- |
| [visits.test.mjs](../tests/visits.test.mjs) | 방문 합계 조회와 증가, 출처 확인, 쿠키 제외와 장애 시 응답 |
| [account-notice.test.mjs](../tests/account-notice.test.mjs) | 계정 안내의 일회용 코드, 만료와 재사용 차단 |
| [admin-transfers-ui.mjs](../tests/admin-transfers-ui.mjs) | 관리자 송금 상태와 신고 목록 화면 |
| [auth-mail.mjs](../tests/auth-mail.mjs) | 외부 요청을 가로채 인증 메일 흐름 확인 |
| [browser.mjs](../tests/browser.mjs) | 브라우저와 로컬 데모 서버 실행 도우미 |
| [closing-release.mjs](../tests/closing-release.mjs) | 빌드된 종료 화면과 메뉴의 모바일·PC 검사 |
| [commands.ts](../tests/commands.ts) | 서버 명령별 허용 필드와 입력 검사 |
| [cutoff.test.mjs](../tests/cutoff.test.mjs) | 접수 마감 시각 전후의 신청과 예약 처리 |
| [db.test.mjs](../tests/db.test.mjs) | 메모리 DB에서 회원, 신청, 예약과 운영 정책 검증 |
| [deadlines.test.mjs](../tests/deadlines.test.mjs) | 홈 화면의 마감 상태 전환 |
| [demo-account.mjs](../tests/demo-account.mjs) | 데모 계정 전환 동작 |
| [dispute-account.test.mjs](../tests/dispute-account.test.mjs) | 신고용 계좌의 보관, 권한과 열람 기록 |
| [early-opening.test.mjs](../tests/early-opening.test.mjs) | 조기 접수용 SQL과 시작 시각 확인 |
| [edge.ts](../tests/edge.ts) | Edge API 요청과 응답 검사 |
| [expenses-ui.mjs](../tests/expenses-ui.mjs) | 식비·숙박비 신청 양식과 입력 동작 |
| [funding-ui.mjs](../tests/funding-ui.mjs) | 분할 후원의 화면 동작 |
| [funding.test.mjs](../tests/funding.test.mjs) | 예약 잔액, 중복 예약과 분할 후원 집계 |
| [guestbook-pages.mjs](../tests/guestbook-pages.mjs) | 방명록의 화면 크기별 배치와 페이지 이동 |
| [guestbook-pagination.test.mjs](../tests/guestbook-pagination.test.mjs) | 방명록 페이지 분할 계산 |
| [guestbook.test.mjs](../tests/guestbook.test.mjs) | 방명록 집계와 공개 범위 확인 |
| [heif.mjs](../tests/heif.mjs) | HEIC 사진의 방향과 크기 변환 |
| [local-privacy.test.mjs](../tests/local-privacy.test.mjs) | 개발 서버에서 비공개 파일 접근 차단 |
| [mail.test.mjs](../tests/mail.test.mjs) | 계좌 수정 안내 메일 처리 |
| [member.test.mjs](../tests/member.test.mjs) | 회원 유형과 가입 조건 |
| [ocr.mjs](../tests/ocr.mjs) | 로컬 한국어 문자 인식 실행 |
| [pg.sh](../tests/pg.sh) | 격리된 임시 PostgreSQL 시작과 종료 |
| [postgres.mjs](../tests/postgres.mjs) | PostgreSQL에서 SQL 회귀 검사 실행 |
| [pull-refresh-ui.mjs](../tests/pull-refresh-ui.mjs) | 모바일 기본 새로고침과 화면 이동 |
| [repeat-requests.test.mjs](../tests/repeat-requests.test.mjs) | 동일 방향 추가 신청의 DB 조건 |
| [repeat-ui.mjs](../tests/repeat-ui.mjs) | 반복 신청 화면과 상태 갱신 |
| [requestNumber.test.mjs](../tests/requestNumber.test.mjs) | 화면 신청 번호와 내부 ID 변환 |
| [screen.test.mjs](../tests/screen.test.mjs) | 학적·영수증·현장 사진의 판독 규칙 |
| [stories-ui.mjs](../tests/stories-ui.mjs) | 총회 이야기 게시와 사진 탐색 화면 |
| [story-edge.ts](../tests/story-edge.ts) | 총회 이야기 API와 사진 처리 |
| [taxi.test.mjs](../tests/taxi.test.mjs) | 택시 관련 신청 규칙 |
| [test_bundle.py](../tests/test_bundle.py) | Edge 함수 단일 파일 조립 |
| [test_name_rows.py](../tests/test_name_rows.py) | 합성 이미지로 이름 행의 위치 판별 |
| [test_vision.py](../tests/test_vision.py) | 합성 문서를 이용한 오프라인 판독 |
| [test_worker_package.py](../tests/test_worker_package.py) | 판독기 배포 파일 구성과 모듈 검사 |
| [ui.mjs](../tests/ui.mjs) | 주요 시나리오를 브라우저에서 순서대로 실행 |
| [upload.mjs](../tests/upload.mjs) | 업로드 전 이미지 변환과 판독 입력 검사 |
| [vision.test.mjs](../tests/vision.test.mjs) | 추가 판독 허용 조건과 결과 대조 |
| [worker.test.mjs](../tests/worker.test.mjs) | 판독 대기열의 권한, 동시 처리와 실패 대응 |

</details>

<details>
<summary><strong>tests/fixtures/</strong> · 사진 변환 테스트 자료</summary>

| 파일 | 역할 |
| --- | --- |
| [large.heic](../tests/fixtures/large.heic) | 대형 합성 이미지 |
| [rotated.heic](../tests/fixtures/rotated.heic) | 회전 정보가 있는 합성 이미지 |

</details>

## 실행과 배포

[로컬 실행 방법](../README.md#로컬에서-보기)을 따라 `npm run dev`를 실행하면 개발 서버가 [데모 데이터](../tools/demo/seed.sql)를 사용합니다. [GitHub Pages](../README.md#github-pages-배포)는 모바일 체험판과 12단계 안내, 운영 대시보드를 제공합니다.

<details>
<summary><strong>저장소 최상위</strong> · 실행 환경과 빌드 설정</summary>

| 파일 | 역할 |
| --- | --- |
| [.editorconfig](../.editorconfig) | 파일 인코딩, 들여쓰기와 줄바꿈 |
| [.env.example](../.env.example) | 웹 앱 환경 변수 예시 |
| [.gitignore](../.gitignore) | 의존성, 빌드 결과, 비밀 설정과 임시 자료 제외 |
| [.nvmrc](../.nvmrc) | 개발용 Node.js 버전 |
| [.prettierrc.json](../.prettierrc.json) | Prettier 코드 형식 설정 |
| [README.md](../README.md) | 서비스 소개와 실제 화면, 실행 및 검사 방법 |
| [index.html](../index.html) | 웹 문서와 Vue 앱이 연결되는 HTML |
| [package-lock.json](../package-lock.json) | 설치할 의존성의 버전과 무결성 정보 |
| [package.json](../package.json) | 실행 스크립트와 의존성 |
| [tsconfig.json](../tsconfig.json) | TypeScript 컴파일 및 타입 검사 |
| [vite.config.ts](../vite.config.ts) | 개발 서버, 파일 접근 범위와 정적 빌드 설정 |

</details>

<details>
<summary><strong>.github/workflows/</strong> · GitHub Actions 자동화</summary>

| 파일 | 역할 |
| --- | --- |
| [ci.yml](../.github/workflows/ci.yml) | 코드, DB와 브라우저 자동 검사 |
| [pages.yml](../.github/workflows/pages.yml) | 모바일 체험판, 12단계 서비스 흐름과 대화 원본, 운영 결과 보고서, 공개용 운영 대시보드를 GitHub Pages로 배포 |

</details>

<details>
<summary><strong>public/</strong> · 브라우저에 제공하는 정적 자산과 Pages 설정</summary>

| 파일 | 역할 |
| --- | --- |
| [_headers](../public/_headers) | 응답 보안 헤더와 캐시 규칙 |
| [_redirects](../public/_redirects) | 직접 방문한 주소를 SPA로 연결하는 규칙 |
| [campus.svg](../public/campus.svg) | 캠퍼스 일러스트 |
| [heif-worker.js](../public/heif-worker.js) | HEIF 형식을 변환하는 웹 워커 |
| [korea-university.png](../public/korea-university.png) | 학교 로고 이미지 |
| [nanum-myeongjo-license.txt](../public/nanum-myeongjo-license.txt) | 나눔명조 사용 조건 |
| [home-start.js](../public/home-start.js) | 첫 화면의 공개 요약 요청을 앞당긴다. |
| [visit-total.js](../public/visit-total.js) | 탭의 마지막 방문 시각으로 집계 여부를 판단한다. |
| [credits-license.txt](../public/home-fonts/credits-license.txt) | 제작자 표기용 글꼴의 배포 조건 |
| [credits.woff2](../public/home-fonts/credits.woff2) | 제작자 표기에 사용하는 글꼴 |
| [home-400.woff2](../public/home-fonts/home-400.woff2) | 홈 본문 글꼴 |
| [home-700.woff2](../public/home-fonts/home-700.woff2) | 홈 강조 글꼴 |
| [home-800.woff2](../public/home-fonts/home-800.woff2) | 홈 제목 글꼴 |
| [nanum-pen-script-license.txt](../public/nanum-pen-script-license.txt) | 나눔손글씨 펜 사용 조건 |

</details>

<details>
<summary><strong>tools/</strong> · 빌드와 배포 보조 도구</summary>

| 파일 | 역할 |
| --- | --- |
| [build-ci.mjs](../tools/build-ci.mjs) | 종료 화면 검사에 쓸 격리 빌드 생성 |
| [bundle.py](../tools/bundle.py) | Supabase 대시보드용 Edge 코드를 단일 파일로 조립 |
| [enable-pages.sh](../tools/enable-pages.sh) | GitHub Pages의 Actions 배포 설정 |

</details>

<details>
<summary><strong>tools/demo/</strong> · 로컬 데모 환경</summary>

| 파일 | 역할 |
| --- | --- |
| [guestbook.mjs](../tools/demo/guestbook.mjs) | 데모 방명록과 후원 예시 생성 |
| [seed.sql](../tools/demo/seed.sql) | 데모 초기 데이터 |
| [server.mjs](../tools/demo/server.mjs) | 개발 서버에서 PGlite로 데모 요청 처리 |
| [winter-assembly.svg](../tools/demo/winter-assembly.svg) | 데모 총회 이야기 예시 그림 |

</details>

<details>
<summary><strong>tools/database/</strong> · DB 명세 생성과 보존 기한 검증</summary>

| 파일 | 역할 |
| --- | --- |
| [catalog.mjs](../tools/database/catalog.mjs) | 메모리 DB에서 스키마 정보 읽기 |
| [check-lifecycle.mjs](../tools/database/check-lifecycle.mjs) | 마감 시각 기준으로 보존과 정리 시점 검증 |
| [descriptions.mjs](../tools/database/descriptions.mjs) | 테이블과 열의 업무상 의미 |
| [diagram.mjs](../tools/database/diagram.mjs) | 외래 키 관계도 생성 |
| [generate.mjs](../tools/database/generate.mjs) | 테이블 명세와 ERD 갱신 및 변경 확인 |

</details>

<details>
<summary><strong>tools/database/study/</strong> · 로컬 전용 DB 설계 실험</summary>

| 파일 | 역할 |
| --- | --- |
| [check.mjs](../tools/database/study/check.mjs) | 비용 항목 분리 전후의 집계 결과 비교 |
| [model.sql](../tools/database/study/model.sql) | 메모리 DB에서 실행하는 비용 항목 분리 모형 |

</details>

<details>
<summary><strong>tools/reference/</strong> · 정책 비교용 예제</summary>

| 파일 | 역할 |
| --- | --- |
| [demo.json](../tools/reference/demo.json) | 정책 비교용 데모 입력 |
| [policy.mjs](../tools/reference/policy.mjs) | 자격과 비용 정책의 참조 함수 |
| [policy.test.mjs](../tools/reference/policy.test.mjs) | 참조 함수의 입출력 검사 |

</details>

<details>
<summary><strong>tools/reference/taxi-split/</strong> · 이전 택시 동승 코드 방식의 참고 자료</summary>

| 파일 | 역할 |
| --- | --- |
| [TaxiJoin.vue](../tools/reference/taxi-split/TaxiJoin.vue) | 동승 코드 참여 화면 |
| [taxi-ui.mjs](../tools/reference/taxi-split/taxi-ui.mjs) | 동승 화면의 별도 브라우저 검사 |

</details>

## 문서와 이미지

서비스의 전체 흐름은 [프로젝트 소개](../README.md), 구성 요소 간 연결은 [시스템 아키텍처](../docs/ARCHITECTURE.md)에 정리했습니다.

<details>
<summary><strong>docs/</strong> · 기술 문서</summary>

| 파일 | 역할 |
| --- | --- |
| [API.md](../docs/API.md) | 작업별 API 입력, 응답과 권한 |
| [ARCHITECTURE.md](../docs/ARCHITECTURE.md) | 서비스 구성과 코드 경로, 테스트 방법 |
| [DATABASE.md](../docs/DATABASE.md) | 테이블 관계, 정규화 검토와 데이터 수명 |

</details>

<details>
<summary><strong>docs/architecture/</strong> · 시스템 구조도</summary>

| 파일 | 역할 |
| --- | --- |
| [architecture.pdf](../docs/architecture/architecture.pdf) | 인쇄용 PDF |
| [architecture.png](../docs/architecture/architecture.png) | 문서에 표시하는 이미지 |
| [architecture.svg](../docs/architecture/architecture.svg) | 확대용 벡터 그림 |

</details>

<details>
<summary><strong>docs/database/</strong> · 현행 스키마와 설계 검토 자료</summary>

| 파일 | 역할 |
| --- | --- |
| [erd.png](../docs/database/erd.png) | 전체 테이블 관계도 |
| [erd.svg](../docs/database/erd.svg) | 확대용 전체 관계도 |
| [funding-erd.pdf](../docs/database/funding-erd.pdf) | 후원 관계도 인쇄본 |
| [funding-erd.png](../docs/database/funding-erd.png) | 후원 관계도 |
| [normalization.pdf](../docs/database/normalization.pdf) | 정규화·비정규화 검토 자료 |
| [proposed-erd.pdf](../docs/database/proposed-erd.pdf) | 개선안 관계도 인쇄본 |
| [proposed-erd.png](../docs/database/proposed-erd.png) | 개선안 관계도 이미지 |
| [proposed-erd.svg](../docs/database/proposed-erd.svg) | 개선안 관계도 벡터 그림 |
| [tables.md](../docs/database/tables.md) | 테이블, 열, 제약과 인덱스 명세 |

</details>

<details>
<summary><strong>docs/app/</strong> · 한 화면에서 신청과 후원을 이어 가는 모바일 체험판</summary>

| 파일 | 역할 |
| --- | --- |
| [index.html](../docs/app/index.html) | 휴대폰 틀, 메뉴와 대화상자, 외부 통신을 막는 정책 |
| [app.css](../docs/app/app.css) | 기기 크기에 맞춘 화면과 서비스 서체, 전환 효과 |
| [brush.js](../docs/app/brush.js) | 운영 화면의 [획 좌표](home/picketStrokes.ts)와 [붓글씨 재생 코드](home/brush.ts)를 브라우저에서 바로 실행할 수 있도록 묶은 파일 |
| [community.js](../docs/app/community.js) | 공개 대화 여섯 건을 이어서 표시하고, 운영 방명록에서 확인한 선배님별로 후원 횟수와 응원 글을 묶어 표시 |
| [community.css](../docs/app/community.css) | 대화 말풍선과 선배님 세 분의 응원을 한 장에 담은 방명록의 화면 구성 |
| [letters.woff2](../docs/app/letters.woff2) · [ink.woff2](../docs/app/ink.woff2) | 대화와 방명록에 쓰는 일부 글자를 추린 [나눔명조](../public/nanum-myeongjo-license.txt)와 [나눔손글씨 펜](../public/nanum-pen-script-license.txt) |
| [app.js](../docs/app/app.js) | 체험용 증빙, 신청, 후원 예약, 잔액, 응원과 감사 인사를 현재 탭에서만 처리 |

붓글씨 원본을 수정하면 저장소 최상위 폴더에서 `npm ci`로 의존성을 설치한 후 아래 명령으로 체험판 파일을 갱신합니다. 완성된 체험판을 보는 데는 빌드가 필요 없습니다.

```sh
npm exec --offline -- esbuild src/home/brush.ts --bundle --format=iife --global-name=AssemblyBrush --charset=utf8 --target=es2020 --outfile=docs/app/brush.js --banner:js="// src/home/brush.ts와 picketStrokes.ts를 정적 체험판용으로 묶었다. 다시 만드는 방법은 src/README.md 참고."
```

</details>

<details>
<summary><strong>docs/flow/</strong> · 모바일 프로토타입과 단계별 화면</summary>

| 파일 | 역할 |
| --- | --- |
| [choose.png](../docs/flow/choose.png) | 후원 대상 선택 |
| [index.html](../docs/flow/index.html) | 클릭으로 화면을 이동하는 프로토타입 |
| [overview.png](../docs/flow/overview.png) | 전체 서비스 흐름도 |
| [received.png](../docs/flow/received.png) | 지원받은 신청 확인 |
| [request.png](../docs/flow/request.png) | 비용 신청 |
| [reserve.png](../docs/flow/reserve.png) | 후원 예약 |
| [signup.png](../docs/flow/signup.png) | 회원가입 |
| [thanks.png](../docs/flow/thanks.png) | 감사 인사 |
| [transfer.png](../docs/flow/transfer.png) | 송금 안내 |
| [verify.png](../docs/flow/verify.png) | 학적 확인 |
| [wait.png](../docs/flow/wait.png) | 후원 대기 |

</details>

<details>
<summary><strong>docs/dashboard/</strong> · 운영 성과와 트래픽</summary>

| 파일 | 역할 |
| --- | --- |
| [index.html](../docs/dashboard/index.html) | 방문·요청, 지원 내역, 소요 시간과 참여 인원을 집계한 독립형 대시보드 |

</details>

<details>
<summary><strong>docs/overview/</strong> · 문서 첫 그림과 흐름 요약</summary>

| 파일 | 역할 |
| --- | --- |
| [account-flow.png](../docs/overview/account-flow.png) | 계정 관련 흐름 |
| [api.png](../docs/overview/api.png) | API 구성 |
| [automation-mobile.png](../docs/overview/automation-mobile.png) | 학적 심사 자동화와 판독기 집계 · 모바일 |
| [automation.png](../docs/overview/automation.png) | 학적 심사 자동화 전후의 판독 흐름과 누적 집계 |
| [catalog.png](../docs/overview/catalog.png) | 테이블 명세 안내 |
| [code.png](../docs/overview/code.png) | 화면, 서버와 검사 파일을 읽는 순서 |
| [data.png](../docs/overview/data.png) | DB 구성 |
| [mobile-demo.gif](../docs/overview/mobile-demo.gif) | 모바일 체험판에서 신청, 분할 후원, 감사 인사와 방명록을 녹화한 30초 미리보기 |
| [service-flow.png](../docs/overview/service-flow.png) | 서비스 진행 흐름 |
| [service.png](../docs/overview/service.png) | 서비스 개요 |
| [timeline-mobile.png](../docs/overview/timeline-mobile.png) | 학생총회 준비 일정 · 모바일 |
| [timeline.png](../docs/overview/timeline.png) | 첫 구현부터 학생총회 개회까지의 준비 일정 |
| [traffic.png](../docs/overview/traffic.png) | 사전 가입부터 최종 화면 배포까지의 시간대별 방문 그래프 |

</details>

<details>
<summary><strong>docs/phones/</strong> · 휴대폰 프레임에 넣은 화면</summary>

| 파일 | 역할 |
| --- | --- |
| [alumni.png](../docs/phones/alumni.png) | 졸업생 이메일 확인과 후원 예약 |
| [mobile.png](../docs/phones/mobile.png) | 모바일 종료 화면과 하단 메뉴 |
| [support-330.png](../docs/phones/support-330.png) | 숙박비 #330 · 숙박 지원에 대한 감사와 응원 · 66,000원 |
| [support-350.png](../docs/phones/support-350.png) | 식비 #350 · 총회 후 식사 · 32,900원 |
| [support-357.png](../docs/phones/support-357.png) | 식비 #357 · 총회 다음 날 아침 식사 · 7,800원 |
| [support-368.png](../docs/phones/support-368.png) | 숙박비 #368 · 총회 전날 숙박 · 50,000원 |
| [support-371.png](../docs/phones/support-371.png) | 11단계에 표시하는 #371 대화 화면 |
| [support-430.png](../docs/phones/support-430.png) | 교통비 #430 · 귀가 기차 · 34,200원 |

</details>

<details>
<summary><strong>docs/screenshots/</strong> · 확대해서 볼 수 있는 화면 캡처</summary>

| 파일 | 역할 |
| --- | --- |
| [alumni.png](../docs/screenshots/alumni.png) | 졸업생 이메일 확인과 후원 예약 |
| [desktop.png](../docs/screenshots/desktop.png) | 데스크톱 종료 화면 |
| [report.png](../docs/screenshots/report.png) | 운영 결과 보고서 모바일 화면 |
| [mobile.png](../docs/screenshots/mobile.png) | 모바일 종료 화면과 하단 메뉴 |
| [support-330.png](../docs/screenshots/support-330.png) | 숙박비 #330 · 숙박 지원에 대한 감사와 응원 · 66,000원 |
| [support-350.png](../docs/screenshots/support-350.png) | 식비 #350 · 총회 후 식사 · 32,900원 |
| [support-357.png](../docs/screenshots/support-357.png) | 식비 #357 · 총회 다음 날 아침 식사 · 7,800원 |
| [support-368.png](../docs/screenshots/support-368.png) | 숙박비 #368 · 총회 전날 숙박 · 50,000원 |
| [support-371.png](../docs/screenshots/support-371.png) | #371 신청 글, 응원과 감사 인사 원본 |
| [support-430.png](../docs/screenshots/support-430.png) | 교통비 #430 · 귀가 기차 · 34,200원 |

</details>
