# 시스템 아키텍처와 코드 구조

![인증과 후원, 공개 사진과 비공개 증빙, 판독기가 연결되는 구조](architecture/architecture.png)

[PNG · 3,200 × 2,200](architecture/architecture.png) · [SVG · 벡터 원본](architecture/architecture.svg) · [PDF · 1쪽](architecture/architecture.pdf)

[서비스 화면과 실행](../README.md) · [코드 구조](#코드-구조) · [회귀 검사와 CI](#회귀-검사와-ci) · [API 계약](API.md) · [데이터베이스](DATABASE.md)

학생은 신청 한 건을 등록하고, 한 명 이상의 동문이 각자 은행 앱에서 송금한다. 서비스가 직접 확인할 수 있는 사실은 **누가 얼마를 예약했고, 누가 송금 완료를 표시했으며, 어떤 신고가 해결됐는지**다. 따라서 홈의 금액과 완료 건수는 은행의 입금 내역과 다를 수 있다.

## 1. 요청이 거치는 곳

위쪽은 브라우저에서 시작한 요청이 서버를 거쳐 저장소로 가는 경로다. 아래쪽은 관리자 화면을 닫아도 실행할 수 있는 판독 작업이다. 화살표는 호출을 시작하는 쪽에서 대상을 향한다. 응답은 대부분 생략했다.

- **공개 조회와 회원 요청**을 구분한다. 공개 통계는 로그인 없이 읽을 수 있다. 회원 작업에는 Firebase ID 토큰을 보낸다. 권한과 학적 상태는 서버가 확인한다.
- **저장 위치**를 구분한다. 공개할 총회 사진은 Supabase Storage에, 신청 증빙은 비공개 R2에 둔다. 회원·신청·예약과 게시물 정보는 PostgreSQL이 관리한다.
- **판독**은 예약 작업이 [Cloud Run 서비스](../services/worker/service.py)를 1분마다 호출하며 시작한다. 판독기는 [서버에서 맡긴 파일](../supabase/functions/fare/scan.ts)을 90초간 유효한 서명 링크로 읽는다. 점선은 신청자 동의와 판독 조건, 사용 한도를 충족할 때만 쓰는 보조 경로다.
- **계좌이체**는 은행 앱에서 이루어진다. 예를 들어 18,000원 신청에 두 동문이 5,000원과 13,000원을 후원하면 하나의 신청 아래에 예약 두 건이 남는다. 신고가 들어오면 해당 예약을 기준으로 조사한다.

그림은 핵심 기능의 설계도다. 메일 발송과 보존 기간에 따른 정리, 로컬 데모는 생략했다. 현재 클라우드 설정이나 가동 상태를 나타내지 않는다. 로고는 [Devicon v2.17.0](https://github.com/devicons/devicon/tree/v2.17.0), 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard)를 사용했다. SVG에 두 배포본의 라이선스와 글꼴을 포함했다.

### 서비스 요청과 증빙 판독 경로

![브라우저의 인증과 서버 요청, 판독기의 증빙 조회와 선택적 보조 판독 경로](overview/service-flow.png)

### 코드에서 확인하기

- **화면**은 [API 클라이언트](../src/api.ts)를 통해 요청한다. 로그인은 Firebase가 담당한다. 서비스 가입 유형과 학적 승인 상태는 별도로 관리한다.
- **서버**는 [요청 처리기](../supabase/functions/fare/handler.ts)에서 토큰과 입력값을 검사한다. 관리자 요청에는 허용된 계정, 추가 인증, DB의 관리자 역할이 필요하다. 판독기와 정리 작업은 각자 별도 인증 경로를 쓴다.
- **DB**는 [RPC 선택 코드](../supabase/functions/fare/database.ts)를 거쳐 신청 소유자, 동의 버전, 처리 시각과 현재 상태를 확인한다. 화면이 표시한 잔액과 실제 잔액이 다르면 예약을 거절한다. 브라우저가 테이블과 저장소를 직접 수정할 수 없다.

### 같은 신청을 끝까지 따라가는 식별자

| 단위 | 기준 | 사용처 |
| --- | --- | --- |
| 회원 | 인증된 사용자와 `fare.profiles` | 가입 유형 및 학적 심사 연결 |
| 신청 | `fare.fare_requests.id` | 신청 금액, 공개 글, 신청 자체에 대한 신고 |
| 예약 | `fare.reservations.id`를 API에서 `rid`로 전달 | 후원자별 금액, 계좌 열람, 송금 표시, 미입금 신고 |
| 쓰기 요청 | `key` | 같은 작업을 재전송할 때 중복 처리 방지 |

운영 화면의 번호는 테스트 신청 한 건을 제외한다. 예를 들어 화면의 **#001은 운영에서 id 2, 데모에서 id 1**이다. 문의를 조사할 때 [번호 변환 코드](../src/shared/requestNumber.ts)로 신청을 찾고 분할 후원은 해당 예약까지 대조한다.

### 마이그레이션별 상태 전환

| 경계 | 처리 규칙 | 제약 |
| --- | --- | --- |
| 회원과 학적 | [020](../supabase/migrations/202612240020_email_sponsors.sql)에서 이메일을 인증한 후원자의 가입 절차를 줄였다. 학생 학적 판독은 관리자 PC를 떠나 서버에서 실행한다. | 메일 인증만으로 학위나 재학 상태를 증명할 수 없다. 기존 신청의 공개 동의는 보존한다. |
| 학적 확인과 비용 접수 | [018](../supabase/migrations/202612240018_direct_matching.sql) 이후 조건을 충족한 신청은 바로 게시한다. | 증빙 제출과 미해결 신고에 따른 예약 차단이 남는다. 판독 모듈이 있다고 해서 모든 비용을 사전에 심사하는 것은 아니다. |
| 신청과 계좌 공개 | [024](../supabase/migrations/202612240024_direct_transfer.sql)는 신청 당시 받은 동의를 해당 예약에 전달한다. | 예전 신청은 예약별 승인과 수령 절차가 남을 수 있다. |
| 신청과 개별 송금 | [041](../supabase/migrations/202612240041_shared_funding.sql)은 동의한 신청에서 여러 송금을 허용한다. | 한 번에 한 명만 예약한다. 신고와 해제는 개별 송금을 구분한다. |

### 같은 계정에서 갈라지는 자료

![학생 계정에서 학적 증빙, 비용 신청, 총회 이야기로 나뉘고 예약별 신고와 방명록으로 이어지는 흐름](overview/account-flow.png)

이 그림은 업무상 연결을 나타낸다. 게시 사진은 증빙 처리 경로를 거치지 않는다. 신고 목록에 필요한 연락처와 증빙을 열 때만 필요한 입력값은 [관리자 응답 처리](../supabase/functions/fare/adminReview.ts)에서 나눈다. 공개 방명록을 연결할 때는 이름을 기준으로 개인을 추정하지 않는다.

## 2. 한 신청에 여러 명이 후원할 때

[신청 화면](../src/requests/Submit.vue)에서 총액과 동의를 기록한다. [후원 금액 입력](../src/funding/FundingAmount.vue)은 남은 금액 안에서 전액 또는 일부를 선택하게 한다. [분할 후원 규칙](../supabase/migrations/202612240041_shared_funding.sql)은 신청과 후원자 각각에 진행 중인 예약을 하나만 허용한다. 여러 동문이 차례로 후원하므로 계좌를 열고 송금하는 동안에는 다음 사람이 기다린다.

| 시점 | 서버에서 일어나는 일 | 이렇게 처리하는 이유 |
| --- | --- | --- |
| 신청 접수 | `OPEN`으로 등록한다. 기존 신청은 자격이 될 때 신청자가 직접 분할 후원에 동의한다. | 이전에 받은 동의 범위를 지킨다. |
| 예약 | `RESERVED`로 바꾸고 남은 금액을 다시 검사한다. 계좌를 열기 전에는 취소하거나 15분 뒤 만료될 수 있다. | 동시에 같은 잔액을 예약하는 일을 막는다. |
| 계좌 열람 | `REVEALED`로 바꾼 뒤 해당 후원자에게 계좌를 보여준다. 이때부터 자동으로 다음 사람에게 넘기지 않는다. | 이미 송금했을 가능성이 있다. |
| 송금 완료 표시 | 사전 동의 건은 후원액을 반영한다. 잔액이 있고 후원이 열려 있으면 다시 `OPEN`, 전액을 채우면 `RECEIVED`가 된다. | 후원 한 번과 신청 한 건의 완료를 구분한다. |
| 신고 접수 | 신청 신고는 신청 단위, 송금 신고는 예약 단위로 기록한다. 분할 송금 신고 중에는 신규 예약을 막는다. | 다른 후원자의 정상 송금 기록을 보존한다. |

기존 신청 중 예약별 동의와 수령 확인 절차를 쓰는 건은 `SENT`를 거칠 수 있다. 계좌 수정 대기는 기존 예약을 유지한다. [운영자 입금 확인](../supabase/migrations/202612240044_admin_receive.sql)은 미해결 신고와 신고 시각을 대조하고 이력을 기록한다.

### 예시로 보는 집계

다른 신청을 제외하고, 공개 가능한 **18,000원**짜리 한 건이 전체 통계에 기여하는 값만 계산했다.

| 사건 | 후원액 합계에 반영 | 완료 건수에 반영 | 다음 후원 |
| --- | ---: | ---: | --- |
| 신청 등록 | 0원 | 0건 | 18,000원까지 가능 |
| 첫 동문이 5,000원 송금 완료 표시 | 5,000원 | 0건 | 13,000원까지 가능 |
| 두 번째 동문이 13,000원 송금 완료 표시 | 18,000원 | 1건 | 전액 충족 |
| 첫 5,000원에 미입금 신고 접수 | 13,000원 | 0건 | 신고 처리 대기 |
| 해당 금액의 입금 확인 후 신고 해결 | 18,000원 | 1건 | 전액 충족 |

미해결 금액은 `fare.funded` 합산에서 빠지고 `fare.part_hold`가 완료 목록 노출을 막는다. [방명록](../supabase/migrations/202612240045_guestbook.sql)은 공개 가능한 완료 신청에서 후원자별 참여를 묶는다. 같은 사람이 공개 여부나 공개 정보를 달리하면 표시 항목이 나뉠 수 있다. 서로 다른 익명 후원자의 메시지는 섞지 않는다.

## 3. 증빙과 게시 사진은 어떻게 달라지는가

| 자료 | 저장 및 조회 경로 | 오류나 삭제 요청이 생겼을 때 |
| --- | --- | --- |
| 학적 화면, 현장 사진, 영수증 | [증빙 처리기](../supabase/functions/fare/evidence.ts)가 형식과 크기를 확인한다. DB에 업로드 정보를 등록하고 비공개 R2에 저장한 뒤 업무 처리를 확정한다. | DB와 파일 저장은 별개다. 중간 실패로 남은 객체는 정리 작업의 대상이 된다. |
| 학번 | 대조용 HMAC과 직접 검토용 임시 암호문을 구분한다. 고지된 절차로 제출된 번호는 권한이 있는 운영자가 원본을 검토할 때만 조회한다. | 결정 또는 보관 기한에 따라 임시 번호를 지운다. 목록에는 원문을 싣지 않는다. |
| 신청 계좌 | [계좌 처리기](../supabase/functions/fare/accounts.ts)가 송금용과 신고 대응용 암호문을 구분한다. | 운영자가 전체 계좌를 볼 때 미해결 송금 신고, 동의, 기한을 확인하고 열람 이력을 남긴다. |
| 총회 이야기 | [게시 처리기](../supabase/functions/fare/stories.ts)가 DB에 초안을 만들고 비공개 Supabase Storage에 사진을 저장한다. 공개 상태를 확인한 서버가 사진을 전달한다. | 삭제 시 게시물을 먼저 숨긴다. 실패한 파일 삭제와 오래된 초안은 다시 정리한다. 행사 종료만으로 공개 글이 사라지지는 않는다. |

**학적 심사**에서는 [판독기](../services/worker/service.py)가 [작업 API](../supabase/functions/fare/scan.ts)에 일감을 요청한다. 판독기는 기한부 주소로 증빙을 읽고 문자 인식 결과를 돌려준다. 추가 판독은 동의와 실행 조건을 확인한다. 서버는 판독 결과를 [심사 규칙](../src/screen.ts)에 대조한다. 같은 이미지 이력은 운영자가 원본을 검토할 수 있지만 다른 계정과 학번이 충돌하면 직접 승인도 제한된다.

## 4. 신청 마감과 최종 화면 공개

| 운영 상황 | 신규 신청 | 기존 신청 후원 | 데이터에 미치는 영향 |
| --- | --- | --- | --- |
| 접수와 후원이 열린 기간 | 가능 | 가능 | 각 업무의 자격과 동의 조건을 적용한다. |
| 접수 시각 경과, 후원 예약 허용 | 불가 | 가능 | 기존 신청과 예약이 남는다. 회원가입은 별도 조건을 따른다. |
| 접수 시각 경과, 후원 예약 중지, 최종 기한 미정 | 불가 | 신규 예약 불가 | 홈에 종료 화면을 보여줄 수 있다. 공개만으로 파기 일정을 시작하지 않는다. |
| 서버의 최종 기한 확정 | 불가 | 기한 경과 후 신규 예약 불가 | 기한 기준으로 이의신청 종료, 자료 정리와 통계 확정 일정이 정해진다. |

[홈 표시 판단](../src/home/usePublicHome.ts)과 [시각 경계 재조회](../src/app/useScheduleRefresh.ts)는 화면을 갱신한다. 실제 접수 가능 여부는 서버가 판단한다. **종료 화면만 보고 증빙이 삭제됐다고 판단할 수 없다.** 최종 기한이 미정이어도 자료별 만료 조건은 따로 확인해야 한다.

## 5. 로컬에서 다시 확인하기

1. [데모 서버](../tools/demo/server.mjs)는 선택한 마이그레이션과 가상 데이터를 PGlite에 올린다. 탭마다 역할을 달리하고 같은 신청을 관찰할 수 있다. 서버를 다시 시작하면 메모리 DB가 초기화된다. [데모 게시물](../src/community/demoStories.ts)은 브라우저의 IndexedDB에 별도로 남는다.
2. [분할 후원 테스트](../tests/funding.test.mjs)에서 예약 충돌, 부분 송금과 신고를 확인한다. [마감 테스트](../tests/cutoff.test.mjs)에서 접수 종료 직후의 후원 가능 여부를 확인한다.
3. 스키마를 추적할 때는 같은 함수 이름을 이후 마이그레이션에서도 검색한다. 일부 변경은 `pg_get_functiondef`로 이전 함수 본문을 읽어 수정한다. 최초 정의와 이후 변경, 테스트가 적용한 순서를 함께 읽는다.

```sh
node --test tests/funding.test.mjs tests/cutoff.test.mjs
npm test
```

이 검증 범위에는 실제 메일 수신, 외부 문자 인식 서비스의 가용성, 운영 저장소의 삭제 완료 여부가 포함되지 않는다.

## 코드 구조

[소스코드 안내](../src/README.md)에서 각 폴더를 펼치면 파일별 역할을 확인할 수 있습니다.

### 요청이 처리되는 경로

| 영역 | 진입점 | 역할 |
| --- | --- | --- |
| 브라우저 | [main.ts](../src/main.ts) → [App.vue](../src/App.vue) | Vue 앱을 시작하고 공통 메뉴와 현재 화면을 조립합니다. |
| API 호출 | [api.ts](../src/api.ts) | 개발 서버와 운영 인증 경로를 구분합니다. |
| 로컬 실행 | [server.mjs](../tools/demo/server.mjs) · [seed.sql](../tools/demo/seed.sql) | Vite 개발 서버에서 PGlite에 마이그레이션과 테스트 데이터를 적용합니다. |
| 서버 | [index.ts](../supabase/functions/fare/index.ts) → [handler.ts](../supabase/functions/fare/handler.ts) | 요청을 받아 신원을 검증하고 조회와 변경 작업을 분기합니다. |
| 상태 저장 | [database.ts](../supabase/functions/fare/database.ts) · [SQL 마이그레이션](../supabase/migrations) | PostgreSQL에서 신청과 예약의 상태 전환을 처리합니다. |
| 판독기 | [service.py](../services/worker/service.py) · [판독 모듈](../services/worker/recognition) | 증빙 이미지에서 심사 규칙에 필요한 정보를 읽습니다. |

### 수정할 기능에서 시작하기

| 바꾸려는 동작 | 먼저 볼 파일 | 이어서 확인할 조건 |
| --- | --- | --- |
| 로그인 후 원래 신청으로 돌아가기 | [화면 선택](../src/app/useNavigation.ts) · [계정 입력](../src/app/AccountForms.vue) | [세션](../src/app/useSession.ts)에서 이전 계정의 늦은 응답을 무시하는지 확인합니다. |
| 새로고침과 화면 이동 | [갱신 시점](../src/app/useRefresh.ts) · [작업 후 이동](../src/app/useActions.ts) | 탭을 가릴 때 계좌를 지우고, 복귀 시 현재 화면에 필요한 정보만 조회합니다. |
| 교통비·식비·숙박비 신청 | [신청서](../src/requests/Submit.vue) · [입력란](../src/requests/ExpenseFields.vue) · [비용 항목](../src/requests/useExpenseItems.ts) | 항목을 바꾸면 영수증의 순서와 동의가 유효한지 다시 확인합니다. |
| 후원 예약과 송금 | [목록](../src/funding/useRecordList.ts) · [예약 동작](../src/funding/useRecordActions.ts) · [송금 화면](../src/funding/TransferPanel.vue) | 신청 번호와 개별 예약 번호를 구분합니다. 계좌가 바뀌면 이전 열람 정보로 송금 완료를 표시할 수 없습니다. |
| 관리자 심사와 신고 | [대기열](../src/admin/useReviewQueue.ts) · [증빙 열람](../src/admin/useProofReview.ts) · [신고 상세](../src/admin/ReportDetails.vue) | 정상 송금과 미입금 신고를 분리합니다. 증빙을 조회하는 동안 목록이 바뀌면 이전 응답을 버립니다. |
| 총회 이야기와 방명록 | [앨범](../src/community/Stories.vue) · [게시물 조회](../src/community/useStorySource.ts) · [쪽 나누기](../src/community/guestbookPages.ts) | 데모와 운영의 데이터 출처를 구분합니다. 익명 후원은 이름으로 묶지 않습니다. |
| 모바일 화면과 글꼴 | [공통 스타일 순서](../src/style.css) · [반응형 규칙](../src/styles/responsive.css) | 공통 규칙 뒤에 너비별 규칙이 적용됩니다. 개별 화면의 전용 스타일은 해당 Vue 파일에서 연결합니다. |

### 학적·비용 판독과 서버 처리

[공통 진입점](../src/screen.ts)은 기존 함수 이름을 유지합니다. 규칙이 바뀌면 다음 순서로 영향 범위를 확인합니다.

1. [1차 판독](../src/screening/primary.ts)이 중복과 증빙 종류를 확인합니다. 현장 사진은 촬영 시각을 확인하고 교통 영수증은 [구간별 대조](../src/screening/receipts.ts)를 거칩니다.
2. [증명서](../src/screening/certificate.ts)에서 KUPID 화면을 받으면 [학적정보](../src/screening/academicRecord.ts)가 [일반 학년 행](../src/screening/gradeRecord.ts)과 [긴 화면·잘린 화면](../src/screening/layouts.ts) 경로를 선택합니다. 일반 학년 행에서는 [학번](../src/screening/gradeNumber.ts), [이름](../src/screening/gradeName.ts), [학과](../src/screening/departments.ts)를 대조합니다.
3. [재판독](../src/screening/vision.ts)은 재시도 가능한 증빙을 선별합니다. [서버 판독 처리](../supabase/functions/fare/scan.ts)는 판독 작업과 재시도 권한을 확인합니다.
4. [서버 진입점](../supabase/functions/fare/handler.ts)에서 요청 검사를 따라가면 [입력값](../supabase/functions/fare/requestInput.ts), [계좌](../supabase/functions/fare/accounts.ts), [신고 열람](../supabase/functions/fare/adminReview.ts), [계좌 수정 메일](../supabase/functions/fare/accountMail.ts), [증빙](../supabase/functions/fare/evidence.ts), [이야기 사진](../supabase/functions/fare/stories.ts) 처리를 찾을 수 있습니다.

**서버 요청**은 [신원 확인](../supabase/functions/fare/identity.ts)을 거친 뒤 [회원 조회](../supabase/functions/fare/memberView.ts)와 [작업별 입력 검사](../supabase/functions/fare/commands.ts)로 나뉩니다. 증빙이 있으면 [업로드 준비](../supabase/functions/fare/stageEvidence.ts)를 거쳐 실제 신청을 확정합니다. [공개 요약](../supabase/functions/fare/publicSummary.ts)의 캐시에는 개인별 조회 결과를 넣지 않습니다.

**이미지 판독**은 [예약 작업](../services/worker/service.py)에서 [증빙 유형별 처리](../services/worker/recognition/certificates.py)로 이어집니다. [문자 인식과 전처리](../services/worker/recognition/engine.py), [포털 화면 배치](../services/worker/recognition/portal.py), [모바일 재판독](../services/worker/recognition/mobile.py)을 나눴습니다. 승인 규칙은 위의 TypeScript 코드에서 확인합니다.

## 회귀 검사와 CI

[워크플로](../.github/workflows/ci.yml) · [명령 정의](../package.json)

### 실행 방법

macOS 또는 Linux에서 프로젝트 루트를 기준으로 실행한다. Node는 [버전 파일](../.nvmrc)을 따르고 Deno와 Playwright는 npm으로 설치한 버전을 사용한다. Python 3.12와 PostgreSQL 서버 도구인 `initdb`, `pg_ctl`이 필요하다. PostgreSQL은 일반 사용자로 실행한다.

```sh
nvm use
npm ci
python3.12 -m venv tmp/test-venv
. tmp/test-venv/bin/activate
python3 -m pip install Pillow==13.0.0
unset VITE_API_URL
npm run verify
```

기본 브라우저는 설치된 Google Chrome이다. CI와 같은 브라우저를 사용하려면 `npx --no-install playwright install chromium`을 실행하고 `TEST_BROWSER=chromium npm run verify:ui`로 확인한다. Linux에서는 브라우저 시스템 의존성과 한글 글꼴이 필요하다. 첫 설치와 Deno의 외부 패키지 다운로드에는 인터넷 연결이 필요하다.

### 변경한 기능별로 실행하기

| 변경한 곳 | 먼저 실행할 명령 | 회귀 검사에서 확인하는 동작 |
| --- | --- | --- |
| 가입·인증·메일 | `npm run test:node`, `npm run test:edge` | [가입 유형과 학교 주소](../tests/member.test.mjs), [메일 발송 제한](../tests/mail.test.mjs), [인증과 권한](../tests/edge.ts) |
| 학적·영수증 판독 | `npm run test:worker`, `npm run test:node` | [신분·학적 대조](../tests/screen.test.mjs), [보조 판독](../tests/test_vision.py), [모듈 묶음](../tests/test_bundle.py), [설치 파일 누락](../tests/test_worker_package.py) |
| 신청·예약·송금 | `npm run test:pg` | [동시 예약과 신청 취소](../tests/db.test.mjs), [분할 후원 및 신고](../tests/funding.test.mjs), [동승 신청과 증빙 수명](../tests/taxi.test.mjs) |
| 계좌·신고·운영자 | `npm run test:node`, `npm run test:edge`, `npm run test:ui` | [계좌 보관과 열람](../tests/dispute-account.test.mjs), [서버 입력 검사](../tests/commands.ts), [송금 상태와 운영자 조치](../tests/admin-transfers-ui.mjs) |
| 방명록·이야기·모바일 | `npm run test:ui`, `npm run test:node` | [익명과 동명이인](../tests/guestbook.test.mjs), [긴 글과 쪽 나눔](../tests/guestbook-pagination.test.mjs), [실제 배치](../tests/guestbook-pages.mjs), [게시·삭제](../tests/stories-ui.mjs), [당겨서 새로고침과 메뉴](../tests/pull-refresh-ui.mjs) |
| 마감 전환·보존 기한 | `npm run verify:ui`, `npm run test:db` | [신청 마감과 후원 마감 전환](../tests/closing-release.mjs), [계좌·증빙 정리 및 통계 확정 경계](../tools/database/check-lifecycle.mjs) |
| SQL·DB 문서 | `npm run test:db` | [명세와 ERD 재생성 비교](../tools/database/generate.mjs), [설계안과 테스트 사례](../tools/database/study/check.mjs) |

### 자동 실행 범위

GitHub에 워크플로를 포함해 푸시하면 push, pull request, 수동 실행에서 세 작업이 독립적으로 동작한다. 같은 참조에 새 실행이 시작되면 이전 실행을 취소한다. 하나가 실패해도 다른 작업은 결과를 남긴다. 로컬의 `npm run verify`는 아래 순서로 실행하며 실패한 명령에서 멈춘다.

1. **core**에서 `npm run verify:core`로 Node, DB 문서, Deno, Python을 검사한다. Node의 커버리지 표는 테스트에서 불러온 `src/**`와 `tools/reference/*.mjs`의 테스트 파일을 제외한 코드만 집계한다. 로드하지 않은 파일과 Vue 화면 전체, SQL, Deno, Python의 실행 범위는 이 비율로 판단할 수 없다.
2. **postgres**에서 `npm run test:pg`로 세 묶음을 각각 새 임시 클러스터에서 다시 실행한다. [전용 소켓](../tests/postgres.mjs)으로 여러 연결을 열어 메모리 DB 검사와 같은 시나리오를 확인한다. TCP 연결은 열지 않는다. 종료하면 [실행 스크립트](../tests/pg.sh)가 이번에 만든 클러스터를 정리한다.
3. **browser**에서 `npm run verify:ui`로 Vue 타입, [테스트 빌드](../tools/build-ci.mjs), 마감 화면, 로컬 데모 8개 스크립트를 검사한다. 마감 화면은 가상 주소와 로컬 응답을 사용한다. 데모는 127.0.0.1의 5191·5194·5196·5197·5198 포트를 공유해 순서대로 실행한다. 같은 컴퓨터에서 화면 검사를 두 번 동시에 실행하지 않는다.

### 실패한 경우

- **DB 불일치**가 나오면 [데이터베이스 안내](DATABASE.md)에서 변경된 SQL과 설명을 먼저 대조한다. `node tools/database/generate.mjs`로 명세와 SVG를 갱신하고 변경분을 검토한다. `--check`는 원본을 고치지 않는다.
- **설계안 불일치**가 나오면 기존 스키마와 제안 스키마의 테이블 이름을 합쳐 [검토서](DATABASE.md#정규화-검토)의 링크와 [전체 ERD](database/proposed-erd.svg)의 이름을 대조한다. 전체 도식의 선과 배치, PNG와 PDF의 시각 검토는 별도로 진행한다.
- **화면 검사** 실패 시 `npm run build:ci && npm run test:closing` 또는 해당 데모 스크립트만 다시 실행할 수 있다. 임시 빌드는 `tmp/ci-build`, 화면 자료는 `tmp/retro-ui`와 `/tmp/ku*`에 남는다. CI는 캡처와 엑셀을 업로드하지 않는다.

실제 메일 수신, 외부 저장소의 삭제 완료, 휴대폰의 브라우저 동작, 운영 권한과 배포 결과는 별도 확인 대상이다. 자동 검사에는 운영 비밀값이나 실사용자 증빙을 넣지 않는다.

## 종료 홈의 방문 집계

종료 홈에서는 [공개 요약](../public/home-start.js)을 먼저 요청하고, [결과 보고서](../src/home/AssemblyResults.vue)는 개인별 자료 없이 정적 집계만 표시한다. [누적 방문](../public/visit-total.js)은 별도의 Pages Function을 거쳐 PostgreSQL의 방문 합계를 읽는다. 집계 요청에 실패해도 본문을 이용할 수 있다.
