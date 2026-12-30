# Edge API

![공개 조회, 회원, 관리자, 서버 작업별 인증 조건과 주요 요청 경로](overview/api.png)

[구조도와 상태 변화 예시](ARCHITECTURE.md) · [현행 분할 후원](#분할-후원-041) · [총회 이야기](#총회-이야기-042)

## 운영 문의를 재현할 때 먼저 구분할 값

- **계정**. 메일 인증 상태, 가입 유형, 학적 승인 여부를 각각 확인합니다. 메일 발송 요청 접수와 실제 수신함 도착도 별개의 사건입니다. [가입 조건](../src/account/studentEmail.ts)과 [회원 전환 테스트](../tests/member.test.mjs)를 참고하세요.
- **신청과 예약**. 화면의 번호에는 행사별 표시 보정이 있습니다. 원본 신청 `id`로 조회한 뒤 신고가 가리키는 예약 `rid`를 대조합니다. 같은 신청의 다른 송금까지 처리하지 않도록 [예약별 정산 검사](../tests/funding.test.mjs)를 확인하세요.
- **공개 범위**. [제출 시점의 동의](../supabase/migrations/202612240024_direct_transfer.sql)와 분할 후원 허용을 따로 읽습니다. 기존 신청을 새 방식으로 해석해 계좌 열람 대상을 늘리지 않습니다.
- **마감**. 응답의 `intake`, `booking`, `ended`와 정식 마감 시각은 서로 다른 판단에 쓰입니다. [홈 화면용 상태](../src/home/deadlines.ts)로 보존 기한을 계산하지 않습니다.

## 식비·숙박비 신청 (040)

expenseVersion이 1이면 request의 direction에 식비 또는 숙박비를 보낼 수 있습니다. legs에는 direction과 같은 method를 가진 한 건만 넣습니다. route는 공개 목록에 표시하지 않는 이용 내용이며 paidAt은 이용일(YYYY-MM-DDT00:00), won은 본인 부담액입니다. 식비와 숙박비에는 교통비의 이용일 범위를 적용하지 않습니다. 신청 접수 기간은 동일합니다. files 순서는 현장 사진, 영수증입니다. 기존 refund-v1에서 식비·숙박비는 refundTerms.expense_wording을 제시하며 동의 기록의 expense_kind로 구분합니다. 별도 예약이나 분할 송금 API는 사용하지 않습니다.

## 공통

운영 사이트의 교통비 신청은 테스트 건(id 1)을 제외해 id 2부터 #001로 표시합니다. 화면 번호는 id에서 1을 뺀 값으로 고정되며, 후원 링크의 request와 API의 id에는 데이터베이스의 원래 값을 사용합니다. 데모는 id 1부터 #001입니다.

기준 경로는 /functions/v1/fare입니다. 브라우저 API 호출의 Origin은 SITE_ORIGIN과 같아야 합니다. 공개 이미지 경로 /storyPhoto는 Origin 검사에 앞서 게시물 공개 여부를 확인합니다. 브라우저의 회원 요청은 Authorization 헤더에 Bearer 방식으로 Firebase ID 토큰을 전달합니다. GET /summary, /stories, /storyPhoto는 공개 조회입니다. /stories는 로그인한 경우 본인 글을 구분합니다. 서버 간 요청인 /scan, /cleanup, /accountMail은 각각 별도 인증 경로를 사용합니다. 관리자는 UID 허용 목록과 DB 관리자 역할 외에 X-Admin 값도 필요합니다. 일반 응답은 JSON이며 /storyPhoto는 이미지로 응답합니다. 브라우저에는 no-store를 지정합니다. 클라이언트가 Supabase 테이블이나 버킷에 직접 접근하지 않습니다.

|메서드·경로|요청 및 결과|
|---|---|
|GET /summary|접수 개시 전부터 publicCarpools에 출발 전 모집 중인 글의 id·kind·origin·destination·departure·seats·note만 출발순으로 제공합니다. 기존 회원 전용 한마디는 빈 문자열로 표시하며 채팅 주소와 작성자 정보는 제외합니다. 공개 접수·후원·열람 여부, 행사 설정, total·count·waiting, verifiedCounts(students·alumni), refundTerms(version·wording), refundVersion=1. 개시 시각부터 증빙 파기 시점 전까지 publicLists 포함. waiting은 서버의 후원 기한이 끝나기 전 미신고 OPEN 중 분할 송금 보류가 없는 건, completed는 RECEIVED 중 분할 송금 보류가 없는 건이며 각각 신청 번호 내림차순으로 id·direction·methods·amount 및 studentPost 공개. completed는 sponsorPost와 선택 감사 인사 thanks도 공개하며 신고 검토 중인 완료 건은 게시 정보 생략|
|GET /me|위 정보와 본인 role, verification, attendance, reason, feedback, message, rows. 관리자는 reports, queue, jobs, failed, flags, uploads, budget, stats, frozenAt, authUsers, authFinished 추가. authUsers는 관리자 제외 미인증 포함 계정 수입니다. 확정 전 조회 실패 또는 확정 후 최초 집계 대기 중에는 null입니다. 인증된 관리자 UID에 X-Admin이 없으면 데이터 없이 403 ADMIN_FACTOR_REQUIRED를 반환합니다. 이 응답에만 추가 인증 화면으로 이동합니다.|
|GET /offers|졸업생의 본인 후원과 신고되지 않은 OPEN 목록. 신청 구간 legs와 공개 글, 증빙 수 proofCount를 제공하며 활성 예약에는 rid, 만료와 동의 여부 추가. 후원 기간에 선택 매개변수 `?request=원래ID`를 보내면 `offerAvailability`에 해당 id와 state(OPEN, IN_PROGRESS, COMPLETED, UNAVAILABLE)를 반환합니다. 본인 예약은 rows에서 확인하고 타인 예약은 진행 여부만 제공합니다.|
|GET /carpools|가입한 회원에게 출발 전 모집 글을 출발순으로 반환합니다. 마감된 글은 작성자와 관리자만 조회하며 링크는 제외합니다.|
|POST /carpoolCreate|학생·졸업생 공통. kind(driver 또는 rider), origin·destination(각 40자), departure(한국 시각 YYYY-MM-DDTHH:mm), seats(1~8), note(선택 120자), chat(카카오톡 오픈채팅 초대 URL). 학적 승인과 무관합니다.|
|POST /carpoolClose|작성자. id와 closed(true 마감, false 재모집)|
|POST /carpoolDelete|작성자 또는 관리자. id로 글 삭제. 출발 시각이나 행사 종료 시 목록에서 내리고 다음 cleanup에서 삭제합니다.|
|POST /join|role은 student 또는 alumni. 재학생 신규 가입은 이메일 인증을 마친 @korea.ac.kr 주소만 허용합니다. 이미 재학생으로 등록된 Gmail 계정은 학적 인증과 재제출을 계속할 수 있습니다. 교통비 신청에는 학적 인증이 필요합니다.|
|POST /verify|details에 name, department. 학부생은 proof="kupid" 및 number(10자리) 필수. files 1장. 재학생 학번은 서버에서 HMAC으로 대조. numberNotice=review-v1이면 직접 검토용 번호도 한시적으로 암호화해 보관|
|POST /request|인증 학생. 교통비 direction은 오는 길 또는 귀가, legs 1~3개. 식비·숙박비는 040 참조, files는 현장 사진 1장과 legs 순서대로 증빙 각 1장(자차는 내비게이션 주행 이력, 그 외는 영수증). account, accountConsent=matched-account-v1, disputeConsent=dispute-account-v2, termsAccepted=true, termsVersion, publication=direct-v2, department(50자), cohort(숫자 두 자리 문자열) 필수. message는 선택 120자. 즉시 OPEN|
|POST /proof|졸업생이 매칭 가능할 때만 미신고 OPEN의 id, slot(0은 현장 사진, 1~3은 교통편별 증빙)으로 image 조회|
|POST /reserve|정수 id로 예약. 분할 후원은 portion과 remaining 포함. 계좌 미열람 시 15분 후 만료. 활성 예약은 동문당·신청당 하나. 기존 클라이언트의 message도 허용. 공개 정보는 받지 않음|
|POST /sponsorPost|예약자만 id·rid로 완료 전 RESERVED(만료 전)·REVEALED·SENT에서 저장. message 선택 120자, 저장하면 신청자에게 전달. publication=sponsor-v1 선택 시 department(50자)와 cohort(두 자리) 필수, name(30자) 선택. 예약마다 동의 시각·버전 저장. 미선택 시 익명. 예약 시간과 계좌 제공 동의는 유지|
|POST /withdrawSponsor|본인 id·rid의 공개 정보·동의 삭제, 지원 완료 후에도 가능. 한마디 유지. me에서 본인만 sponsorIdentity·sponsorSavedAt 조회 가능. 미신고 RECEIVED에서만 sponsorPost에 동의한 공개 정보 병합. 취소·만료·게시 삭제·최종 파기 시 한마디와 정보 삭제|
|POST /report|학적 인증 재학생과 졸업생이 다른 사람의 매칭 대기 중인 신청(OPEN)만 신고 가능. id와 category(amount, repeat, route, travel_date, other), detail 70자 이내(other일 때 필수). 접수 시 해당 신청의 예약·증빙 열람 차단. 지원 완료 등 상태가 바뀐 경우 409|
|POST /resolveReport|관리자. id, reportId, resolution(dismiss 기각, remove 게시 중단). 지원 완료 및 금액 유지|
|POST /cancel (신청 취소)|본인 내 요청의 id, kind=request, created=cancelVersion 원문. rid 없이 호출. 매칭 대기 중인 미신고 신청만 취소 가능. 성공 시 cancelled=true, 상태가 바뀌면 409. 재신청 시 새 번호 발급|
|POST /consent, /cancel|id와 예약 UUID rid. 기존 신청의 예약별 동의, 미열람 시 당사자 취소|
|POST /requestAccountFix|계좌를 열람한 후원자만 id, rid, accountVersion, unpaid=true, reason(number, bank, holder, missing)을 제출. 기존 예약을 유지하고 fixReason이 있는 동안 열람과 송금 완료를 차단|
|POST /changeAccount|신청자만 id, accountVersion, account, accountConsent=matched-account-v1, disputeConsent=dispute-account-v2 제출. 매칭 대기는 created=cancelVersion, 열람 후 수정 요청은 rid 필수. 수정된 계좌는 기존 암호문을 교체|
|POST /disputeAccount|추가 인증을 마친 운영자 전용. id, rid, key로 미해결 송금 신고 한 건의 신청자 은행명(bank)과 전체 계좌번호(number)를 반환하고 dispute-account-v2 동의 건에만 예금주(holder)를 포함합니다. /me에는 accountAvailable 여부만 포함됩니다. 미동의, 만료, 신고 종료, 중복 요청은 409, 권한 부족 또는 열람 중지는 403입니다.|
|POST /reveal|id, rid. 해당 동문에게만 커밋 후 account 문자열 반환. REVEALED 상태에서만 재열람 가능. 수정 후 반환된 revealKey는 /sent에 필수이며 다음 수정 시 무효|
|POST /sent, /receive, /dispute|id, rid. 신규 신청은 송금 표시 시 해당 예약 금액을 반영하고 전액을 채우면 신청 완료. receive는 기존 신청의 수령 확인 또는 분쟁 후 입금 확인. 당사자 또는 관리자가 신고할 수 있고 신규 완료 건도 미입금 신고 가능|
|POST /receive (운영자)|추가 인증 필수. key, id, rid, kind='dispute', approve=true, created=dispute.reportedAt. 해당 예약의 미해결 신고와 시각이 일치해야 하며, 이미 처리됐거나 다른 신고로 바뀌면 새 요청에 409 반환. 분할 후원은 해당 금액만 반영|
|POST /thank|id, rid, message. 해당 신청자만 신규 지원 완료 후 감사 인사 120자 이내 공개·수정 가능. 빈 문자열로 삭제. 공개 글 신고 중 및 삭제 후 차단|
|POST /read|최신 상태 알림 읽음 처리|
|POST /review|관리자 자격 인증 전용. kind=verify, ref, created와 approve. 보완은 reason 필수. KUPID 수동 승인 시 kupidReviewed=true와 같은 관리자가 열람한 obj 필요. /me의 manualDuplicateVersion=1이고 동일 이미지 이력만 있는 재학생 건은 운영자 확인 후 reason=MANUAL_DUPLICATE_V1을 함께 전달. 기존 인증 학번과 충돌 시 승인 불가|
|POST /file|관리자. obj UUID로 접근 가능한 증빙의 image 데이터 URL 반환. showSubmittedNumber=true는 검토 권한과 임시 번호의 유효 조건을 충족할 때만 번호 제공|
|POST /unpaid|관리자. id, rid, both=true. 양측 미송금 확인 후에만 재개. 완료 후 자료가 삭제된 건은 재신청 필요|
|POST /pause|관리자. intake, booking, sharing 중 변경할 불리언. false가 중지|
|POST /retry|관리자. 삭제 실패 재처리|
|POST /cleanup|스케줄러 전용. 별도 Bearer CLEANUP_TOKEN. 예약 만료와 삭제 큐 처리|

/request와 /changeAccount는 신청자가 직접 동의한 disputeConsent=dispute-account-v2가 필수입니다. 누락하거나 v1 또는 불리언을 보내면 422가 반환됩니다. 구버전의 dispute-account-v1은 은행과 번호만 보관하며 예금주를 소급해 추가하지 않습니다. 기존 accountConsent와 별개입니다. 동의 없이 수정하면 기존 계좌와 신고용 사본 모두 유지됩니다. 별도 보관은 후원 마감 7일 후까지이며 마감일이 미정이면 동의부터 최대 7일입니다.

관리자 GET /me의 미해결 신청 신고(reports[].applicant)와 송금 신고(queue[].details.dispute.applicant)에는 신청 시각(submittedAt), 학과·입학 연도 끝 두 자리·신청 메시지 전체(post), 현재 신청 시점의 동의 기록(consents), 보관 중인 증빙별 구간(proofSlots, 0은 현장 사진), 확인된 가입 이메일(email, 확인 불가 시 null)이 포함됩니다. 신청자의 내부 계정 키와 계좌 정보는 포함하지 않습니다. 신고가 끝나면 해당 항목은 사라집니다.

일반 POST는 Content-Type application/json과 매 작업마다 새로운 key(UUID)를 사용합니다. 같은 작업 재시도에는 원래 key를 유지합니다. 성공은 보통 {}이며 DB에 반영한 키의 중복 요청은 {"repeat":true}입니다. 계좌는 중복 응답에 포함되지 않습니다. 통신이 끊기면 /me로 먼저 확인하세요. 미확인 송금은 다시 실행하지 마세요. 파일 업로드 재시도는 별도 저장 예산이 들 수 있습니다.

```json
{
 "key":"00000000-0000-4000-8000-000000000001",
 "direction":"귀가",
 "accountConsent":"matched-account-v1",
 "disputeConsent":"dispute-account-v2",
 "fundingConsent":"multiple-v1",
 "publication":"direct-v2","department":"경영학부","cohort":"26",
 "termsAccepted":true,"termsVersion":"refund-v1",
 "legs":[{"method":"기차","route":"조치원 → 서울","won":13800,"paidAt":"2026-12-27T00:00"}],
 "account":{"bank":"가상은행","holder":"가상예시","number":"000000"},
 "files":["data:image/jpeg;base64,<현장 사진>","data:image/jpeg;base64,<영수증>"]
}
```

서버는 각 교통편의 `won`을 검증한 뒤 그 합계를 신청 금액으로 저장합니다. 같은 방향도 여러 건을 독립적으로 신청할 수 있습니다. 신규 신청에는 id를 보내지 않습니다. 보완은 내 요청에서 받은 id와 revisionVersion을 각각 id와 created로 보내며, 본인 소유의 같은 방향 NEEDS_CHANGES만 해당 번호로 재접수합니다. 현장 사진은 재사용할 수 있지만 동일 계정에서 같은 교통편 증빙 파일을 중복 제출하면 409입니다. 취소 및 보완 요청으로 중단된 건은 제외합니다.

자차는 `method="자차"`로 전달합니다. `paidAt`에는 한국 시간 운행일을 `2026-12-27T00:00` 형식으로, `won`에는 해당 구간의 주유비를 원 단위로 입력합니다.

택시 교통편에는 신청자를 포함하고 기사를 제외한 탑승 인원 `passengers`(정수 1~99)를 함께 보냅니다. 다른 교통편에서는 이 필드를 생략합니다. 일반 신청은 결제자 한 명이 실결제액을 신청하며 인원에 따라 금액을 조정하지 않습니다. 목록의 `methods`에는 `택시 3명`처럼 표시하고 인원 기록이 없는 기존 건은 `택시`로 표시합니다.

전체 요청은 3,750,000바이트 이내이며, 저장 한도는 장당 850,000바이트입니다. `me`와 `summary`가 `certificateUploadVersion: 2`를 반환하면 `verify`는 100~2,500px의 단일 스캔 베이스라인 JPEG 한 장을 받습니다. 데이터 URL은 최대 1,133,359자입니다. Edge는 메타데이터와 파일 끝의 부가 데이터를 버리고 디코딩 검증 후 재압축 없이 저장합니다. 현장 사진과 교통편별 증빙은 장당 데이터 URL 920,000자, 100~1,500px 이내이며 Edge에서 재인코딩합니다. 구간별 금액은 양의 정수로 입력합니다. 검증된 구간 금액의 합이 신청액입니다.

오류 예시는 `401 {"error":401}` 토큰 무효, `403 {"error":403}` 소유권·역할·운영 설정 불충족, `409 {"error":409}` 경합·만료·교통편 증빙 중복, `422 {"error":422}` 잘못된 금액·사진·대조값, `429 {"error":429}` 예산 또는 요청 한도, `503 {"error":503}` 설정 누락·저장소 장애입니다.

신규 신청은 OPEN → RESERVED → REVEALED → RECEIVED 순입니다. RECEIVED는 후원자가 송금 완료를 표시한 상태이며 은행의 입금 검증은 하지 않습니다. 보완 시 NEEDS_CHANGES에서 같은 번호로 재접수합니다. 미열람 상태에서만 만료됩니다. 기존 사전 동의 없는 신청은 SENT와 학생 수령 확인 단계를 유지합니다. DISPUTED는 자동 재배정되지 않습니다. 단일 행사 행과 신청 행을 잠가 변경을 직렬화하고 부분 유일 인덱스로 경합을 제한합니다. 대규모 동시 쓰기 성능은 별도 검증 대상입니다.

## R2 차단 및 소유자 승인

- summary, me, offers의 quotaLocked는 업로드·열람 잠금입니다. 관리자 me에만 quota 배열과 quotaOwner를 제공합니다. quota의 used에는 reserved가 포함됩니다. bytes는 바이트, writes와 reads는 횟수입니다. ceiling과 next는 백분율입니다.
- POST /approveQuota에는 key, lockId, ceiling(서버가 제시한 next)을 전송합니다. 관리자 인증과 서버 지정 R2_OWNER_UID를 모두 확인합니다. 타인 403, 오래된 잠금 또는 임의 기준 변경 409입니다. 승인 후 me를 새로 조회합니다.
- 차단된 증빙 업로드나 원본 열람은 HTTP 429 및 {"error":"R2_LOCKED"}를 반환합니다. DB에서는 차단 상태를 먼저 커밋합니다. 내부 batch는 공개 API 대상에서 제외됩니다. 기존 /pause는 잠금에 영향을 주지 않습니다.


## 반환 조건

교통비 신청 요청은 서버가 제공한 `refundTerms.version`을 `termsVersion`으로 제출합니다. 동의가 없거나 문구 버전이 다르면 422를 반환합니다. 신청자의 동의와 publication 버전은 해당 신청에 연결하며 계좌 제공 동의와 별개입니다. 기존 버전의 문구를 고치지 않고 새 버전을 추가합니다. 개별 동의 기록은 공개 API로 제공하지 않습니다.

## 서버 판독

- POST /scan은 전용 Cloud Run 서비스 계정의 Google ID 토큰만 허용합니다. 토큰의 발급자, 고정 대상 주소, 고유 번호, 인증된 이메일을 검증합니다. 응답은 대기 건 한 개에 대한 일회성 처리 번호 및 90초간 유효한 개별 R2 읽기 URL 목록입니다. 처리 번호는 120초 후 만료됩니다.
- 판독기는 이미지별 문자와 신뢰도만 전달합니다. 서버가 신청 시점, 학적 증빙, 표시된 학번과 중복을 다시 확인합니다. 판독기가 승인 여부나 신청자를 지정할 수 없습니다.
- POST /scanSwitch는 소유자의 관리자 추가 인증과 DB 역할 확인 후 enabled를 반영합니다. 관리자 GET /me의 serverOCR에 마지막 접속 시각, 시도 수, 한도, 승인 수, 직접 검토 사유를 제공합니다.


## 재학생 학적 심사와 졸업생 가입

`certificateReviewVersion: 4`부터 학부생은 KUPID 학적정보 화면만 접수합니다. 승인 시 서버에서 학번을 대조합니다. 학번이 이미 일치했으나 다른 항목의 직접 확인이 필요한 경우 동일 신청의 관리자 대기열에만 `details.idMatched`로 대조 결과를 제공합니다. 신청자가 보낸 일치 여부는 무시합니다. 졸업생은 이메일 확인과 참여 유형 선택으로 가입이 완료됩니다. `verification`은 `NOT_REQUIRED`이며 증빙 제출은 차단합니다. `verifiedCounts`의 students는 재학생 인증 수, alumni는 졸업생 가입 수입니다.

신청서에 direct-v2 동의를 기록한 경우 졸업생은 매칭 대기 중에만 상세 구간과 증빙을 확인하고 예약할 수 있습니다. 기존 direct-v1 신청은 당시 졸업 인증을 받은 회원만 접근합니다. 신규 신청은 계좌 제공 사전 동의를 신청자·신청 건·금액·동의 시각과 함께 기록합니다. 일치하는 예약만 directTransfer가 참이며 해당 후원자가 바로 계좌를 열 수 있습니다. 사전 동의가 없는 기존 신청은 예약별 동의를 받아야 합니다.

## 분할 후원 (041)

[신청과 예약 규칙](../supabase/migrations/202612240041_shared_funding.sql)에서 DB 기능 버전 `fundingVersion=1`을, Edge에서 `fundingEdge=1`을 제공합니다. 분할 후원은 하나의 신청에 여러 후원자가 차례로 송금하는 방식입니다.

| 경로 | 요청과 결과 |
| --- | --- |
| POST /request | 현재 신청 화면은 `fundingConsent="multiple-v1"`을 포함합니다. 동의가 없는 기존 신청은 전액 예약 방식을 유지합니다. |
| POST /enableFunding | 신청자 본인의 `canEnable`이 참인 행에서 `key`, `id`, `created=cancelVersion`, `accountVersion`, `fundingConsent="multiple-v1"`을 보냅니다. 서버에서 상태와 동의를 다시 확인합니다. |
| POST /reserve | 분할 가능 건은 `key`, `id`, 이번 송금액 `portion`, 조회 당시 잔액 `remaining`을 보냅니다. 두 금액은 원 단위 정수이며 1 ≤ portion ≤ remaining입니다. 전액도 같은 형식입니다. 형식이나 범위 오류는 422, 잔액 변경이나 예약 충돌은 409입니다. |
| POST /sent | 일부만 채우면 `partial=true`로 응답합니다. 후원이 계속 가능한 동안 잔액을 다시 예약할 수 있습니다. |
| POST /dispute, /receive | `rid`로 특정 송금 건을 구분합니다. 조사 중인 금액은 후원액에서 제외하고 신규 예약을 보류합니다. 입금이 확인되면 해당 금액만 다시 합산합니다. |

같은 방향의 반복 신청은 039부터 가능합니다. 같은 증빙을 재사용하는 검사는 별도로 적용됩니다. 분할 후원 신청에서 `goal`은 신청 총액, `funded`는 인정된 송금액입니다. 후원 대기 목록에서 `amount`는 예약 가능한 잔액입니다. 미해결 신고가 있는 경우 신청 단위의 `PART_HOLD`와 개별 송금의 `DISPUTED`가 조회 화면에 나타날 수 있습니다.

## 총회 이야기 (042)

| 경로 | 요청과 결과 |
| --- | --- |
| GET /stories | 최신 게시물부터 `posts`에 id, caption, count, created, mine을 반환합니다. |
| GET /storyPhoto | `story`에 게시물 UUID, `slot`에 0부터 시작하는 사진 순번을 전달합니다. 공개 상태를 검사한 뒤 사진을 반환합니다. |
| POST /storyPost | 학적 승인 재학생이 `consent="public-story-v1"`, `photos` 1~4장, `caption` 문자열 최대 160자를 제출합니다. |
| POST /storyDelete | 작성자 또는 관리자가 `storyId`로 게시물을 숨깁니다. 사진 삭제가 실패하면 정리 작업에서 재시도합니다. |

[게시 권한 검사](../supabase/migrations/202612240042_assembly_stories.sql)는 행사 설정의 intake가 켜져 있고 deadline이 미정이거나 미래인지 확인합니다. 교통비 접수 종료 시각인 closes만으로 게시 가능 여부를 판단하지 않습니다. [게시 처리기](../supabase/functions/fare/stories.ts)는 비공개 버킷에 파일을 올리고 게시 상태를 draft에서 live로 전환합니다.

## 송금 관리와 방명록 (043~045)

- [관리자 송금 상태](../supabase/migrations/202612240043_admin_transfer_status.sql)는 계좌 열람 시각 `openedAt`, 수정 사유 `fixReason`, 수정 여부 `corrected`를 제공합니다. 계좌를 열었다는 정보만으로 미입금 신고가 접수되지는 않습니다.
- [관리자 입금 확인](../supabase/migrations/202612240044_admin_receive.sql)은 위 표의 운영자용 /receive 요청이 처리되면 `admin_receive` 감사 기록을 남깁니다.
- [방명록](../supabase/migrations/202612240045_guestbook.sql)은 공개 목록이 제공될 때 `publicLists.guestbook`에 공개 가능한 완료 건의 후원 횟수와 메시지를 묶습니다. 후원 계정과 공개 정보 조합으로 구분하며 익명 후원자도 계정별로 나뉩니다.

## 택시 동승 코드 신청 (037, 사용 종료)

동승 코드 방식의 POST /taxiPreview와 POST /taxiRequest는 현재 [Edge 처리기](../supabase/functions/fare/handler.ts)에서 409를 반환합니다. 택시 인원은 일반 /request의 `passengers`에 기록합니다. 여러 동문이 한 건을 지원할 때는 041의 분할 후원 절차를 따릅니다.

[동승 신청 화면](../tools/reference/taxi-split/TaxiJoin.vue)과 [해당 화면의 테스트](../tools/reference/taxi-split/taxi-ui.mjs)는 동승 코드로 생성된 신청의 동작을 확인하기 위한 참조 코드입니다. 현재 앱과 자동 검사에는 포함되지 않습니다.

현재는 한 신청에 여러 동문이 순차적으로 후원할 수 있다. 탑승 인원과 신청 총액은 [화면 검사](../tests/ui.mjs), 분할 후원은 [후원 검사](../tests/funding-ui.mjs), 이전 신청 처리 규칙은 [DB 검사](../tests/taxi.test.mjs)에서 확인한다.

## 종료 홈의 방문 집계

[Pages Function](../functions/api/visits.js)의 `GET /api/visits`는 합계를 조회한다. `POST`는 같은 출처에서 `X-Visit: 1`을 보낼 때 1회 증가를 요청한다. 두 방식 모두 `{ visits: number }`를 반환한다. 출처·메서드 오류는 403, 설정 누락이나 집계 장애는 503이다. 클라이언트는 같은 탭에서 마지막 접속 후 30분 이내면 조회만 한다. 브라우저 저장소에 접근할 수 없을 때는 새 탐색을 집계한다.
