# 고려대학교 세종캠퍼스 학생총회 참석 비용 지원

<p align="center">
  <a href="https://yoondonglee.github.io/ku-sejong-fare-public/app/"><img src="docs/overview/mobile-demo.gif" width="320" alt="모바일 체험판 열기. 붓글씨로 시작해 교통비 18,000원을 신청하고 두 선배가 9,000원씩 후원한 뒤 감사 인사와 방명록을 보는 30초 녹화입니다."></a>
</p>

<p align="center">
  <a href="https://yoondonglee.github.io/ku-sejong-fare-public/app/"><strong>모바일 체험판 열기</strong></a><br>
  <a href="https://yoondonglee.github.io/ku-sejong-fare-public/">12단계 흐름</a> ·
  <a href="https://yoondonglee.github.io/ku-sejong-fare-public/dashboard/">운영 대시보드</a> ·
  <a href="https://ku-sejong-fare.pages.dev/">운영 사이트</a>
</p>

[기획 배경](#기획-배경) · [운영 성과](#서비스-운영-성과) · [업무 자동화](#업무-자동화) · [선후배가 나눈 마음](#선후배가-나눈-마음) · [모바일 서비스 흐름](#모바일-서비스-흐름) · [프로젝트 구조](#프로젝트-구조) · [기술 문서](#기술-문서) · [로컬 실행](#로컬에서-보기) · [검사와 빌드](#검사와-빌드) · [권리 안내](#공개-범위와-권리)

학생총회에 참석한 후배의 교통비·식비·숙박비를 동문이 지원하는 비공식 서비스입니다. 한 신청에 여러 선배가 차례로 후원할 수 있습니다. 송금은 은행 앱에서 직접 하고, 서비스는 송금 완료 표시와 신고 처리 결과를 바탕으로 집계합니다.

## 기획 배경

학생총회를 앞두고 에브리타임 게시판을 모니터링해 학생들의 왕복 교통비 지원 수요를 파악했습니다. 이를 바탕으로 동문이 후배의 이동 경로와 영수증을 확인하고 교통비를 직접 지원할 수 있는 서비스를 기획했습니다.

<a href="docs/overview/timeline.png"><picture><source media="(max-width: 600px)" srcset="docs/overview/timeline-mobile.png"><img src="docs/overview/timeline.png" alt="2026년 12월 24일 신청 기능 구현, 26일 계좌 제공 절차 간소화, 27일 오전 9시 신청과 후원 시작, 오후 1시 총회 개회. 예매만 한 표는 제외하고 후원 후 환불로 생긴 초과분은 후원자에게 반환"></picture></a>

예매 내역만으로 후원을 받으면 나중에 승차권을 취소해 후원금과 환불금을 모두 받는 상황이 생길 수 있었습니다. 이를 방지하기 위해 사전에는 가입과 학적 인증만 진행하고, **총회 당일인 12월 27일 오전 9시에 신청과 후원을 함께 시작했습니다.**

현장에 도착한 학생은 사진과 영수증을 첨부해 실제로 부담한 교통비만 신청하도록 했습니다. 신청 시에는 [반환 조건](supabase/migrations/202612240007_refund_terms.sql#L8-L12)에도 동의를 받았습니다. 후원금을 받은 뒤 승차권을 취소하거나 일부 금액을 환불받은 경우에는 운영자에게 알리고 **초과 수령액을 해당 후원자에게 직접 반환**하도록 했습니다.

첫 버전을 만든 12월 24일부터 총회까지는 **사흘**, 당일 접수 시작부터 오후 1시 개회까지는 **네 시간**이었습니다. 초기 설계에서는 동문이 후원하려면 운영자의 영수증 검토를 기다려야 했고, 예약 뒤에는 학생이 다시 접속해 계좌 공개를 승인해야 했습니다.

총회 전날 이 두 단계를 바꿨습니다. 학적 인증을 마친 학생이 증빙을 첨부하면 [신청을 바로 게시](supabase/migrations/202612240018_direct_matching.sql)하고, [계좌 제공 동의](supabase/migrations/202612240024_direct_transfer.sql)는 신청할 때 받았습니다. 학생이 총회에 집중하는 동안에도 동문은 예약 후 바로 송금할 수 있었습니다.

## 서비스 운영 성과

**[운영 대시보드 열기 ↗](https://yoondonglee.github.io/ku-sejong-fare-public/dashboard/)** · 시간대별 방문·요청, 항목별 지원액, 신청부터 송금 표시까지 걸린 시간과 참여 인원을 확인할 수 있습니다.

동문 **135명**이 총 **9,780,483원**을 후원했습니다. 신청자 235명 중 **233명**이 한 번 이상 지원받았습니다.

| 지표 | 운영 기록 |
| --- | --- |
| 지원율 | **99.1%** · 전부 취소한 신청자 제외 |
| 완료 | 신청 405건 · 송금 표시 409회 |
| 시간 | 중앙값 **3분 46초** (404건)<br>신청부터 마지막 송금 표시까지 |
| 방문 | **13,364회** · 모바일 8,620회(64.5%) |
| 트래픽 | HTTP 요청 **477,728건** · 13.91 GB |

[![시간대별 방문 추이. 사전 가입·준비 기간 3,175회, 신청 개시 이후 10,189회. 12월 28일 0시부터 한 시간 동안 835회로 가장 많았습니다.](docs/overview/traffic.png)](https://yoondonglee.github.io/ku-sejong-fare-public/dashboard/)

**12월 28일 0시부터 한 시간** 동안 방문 835회, HTTP 요청 61,061건을 기록했습니다. 분당 요청은 0시 45분에 1,913건으로 가장 많았습니다.

> 트래픽은 2026년 12월 24일 0시부터 최종 화면을 배포한 29일 0시 30분 40초까지의 Cloudflare 집계입니다. 27일 오전 9시에 신청을 열었습니다. 방문 횟수에는 재방문과 시험 접속이 포함되며, 운영 사이트 하단의 누적 방문 수는 집계 종료 후에도 늘어납니다.

## 업무 자동화

<a href="docs/overview/automation.png"><picture><source media="(max-width: 600px)" srcset="docs/overview/automation-mobile.png"><img src="docs/overview/automation.png" alt="관리자 브라우저에서 실행하던 학적 판독을 Cloud Run으로 옮겨 1분마다 처리합니다. 자격과 대조 기준을 충족하면 자동 승인하고, 불일치와 중복 의심 건은 운영자가 확인합니다."></picture></a>

학교 이메일만으로는 현재 학적을 확인할 수 없어 신청자마다 학적정보 화면과 입력값을 대조해야 했습니다. 초기에는 운영자가 다른 탭으로 이동하면 브라우저에서 실행 중이던 문자 인식이 멈출 수 있었습니다. 이 작업을 서버로 옮겨 **관리자 화면을 닫아도 1분마다 대기 건을 확인**하도록 했습니다.

- **학적 확인** — [Cloud Run 판독기](services/worker/service.py)가 [Tesseract OCR](services/worker/recognition/engine.py)을 사용해 KUPID 화면을 읽습니다. 서버는 성명·학번·학과를 신청 정보와 대조하고, 과거 휴학 이력과 학년 옆의 현재 상태를 구분합니다.
- **예외 처리** — 긴 화면이나 일부가 잘린 캡처는 [배치에 맞춰 판독](src/screening/layouts.ts)합니다. 학번을 따로 잘라 읽은 결과와 원본 행에서 읽은 결과가 [서로 다르고 둘 다 신뢰도가 높으면](src/screening/gradeNumber.ts) 운영자가 확인합니다. [판독 테스트](tests/screen.test.mjs)로 학번 충돌과 중복 의심 사례를 확인할 수 있습니다.

**12월 29일 중간 집계**에서 이미지 판독 시도는 **396회**, 자동 승인은 **234건**이었습니다. [판독 시도 대비 자동 승인 비율](supabase/migrations/202612240008_worker.sql#L88-L108)은 59.1%입니다. 같은 이미지의 재시도까지 집계하므로 이 비율은 학생별 승인율이나 OCR 정확도와 다릅니다.

### 예약부터 운영 통계까지

- [후원 예약](supabase/migrations/202612240041_shared_funding.sql) 시 남은 금액을 다시 계산합니다. 계좌를 열지 않은 예약은 15분 뒤 만료됩니다. 열람 후에는 이미 이체했을 수 있어 다음 후원자에게 자동으로 넘기지 않습니다.
- [신고 분류](src/admin/useReviewQueue.ts) 시 미입금·오류 신고를 검토 목록 상단에 표시합니다. 송금 진행 중인 건과 계좌 수정 대기 건은 별도 목록에 모읍니다.
- [운영 통계](src/shared/report.ts)는 신청·수혜·후원 인원과 지원 금액을 같은 기준으로 집계해 화면과 엑셀에 표시합니다.

## 선후배가 나눈 마음

후배의 신청 글과 선배의 응원을 신청번호별로 모아 보여줍니다. 후배가 감사 인사를 남기면 마지막에 이어집니다. 아래는 2026년 12월 29일 [운영 사이트](https://ku-sejong-fare.pages.dev/)에서 캡처한 모바일 화면입니다. 휴대폰 프레임을 씌운 화면을 누르면 캡처 원본을 볼 수 있습니다.

**교통비 #371 · 식비 #357 · 숙박비 #368**

<p align="center">
<a href="docs/screenshots/support-371.png"><img src="docs/phones/support-371.png" width="260" align="top" alt="교통비 #371 · 오는 길 고속버스·기차 · 20,200원"></a>
<a href="docs/screenshots/support-357.png"><img src="docs/phones/support-357.png" width="260" align="top" alt="식비 #357 · 총회 다음 날 아침 식사 · 7,800원"></a>
<a href="docs/screenshots/support-368.png"><img src="docs/phones/support-368.png" width="260" align="top" alt="숙박비 #368 · 총회 전날 숙박 · 50,000원"></a>
</p>

**교통비 #430 · 식비 #350 · 숙박비 #330**

<p align="center">
<a href="docs/screenshots/support-430.png"><img src="docs/phones/support-430.png" width="260" align="top" alt="교통비 #430 · 귀가 기차 · 34,200원"></a>
<a href="docs/screenshots/support-350.png"><img src="docs/phones/support-350.png" width="260" align="top" alt="식비 #350 · 총회 후 식사 · 32,900원"></a>
<a href="docs/screenshots/support-330.png"><img src="docs/phones/support-330.png" width="260" align="top" alt="숙박비 #330 · 숙박 지원에 대한 감사와 응원 · 66,000원"></a>
</p>

## 모바일 서비스 흐름

[![재학생이 증빙과 비용을 올리고 졸업생이 전액 또는 일부를 은행 앱으로 송금한 뒤 서로 응원과 감사를 나누는 흐름. 누르면 모바일 체험판이 열립니다.](docs/overview/service.png)](https://yoondonglee.github.io/ku-sejong-fare-public/app/)

### [모바일 체험판 열기](https://yoondonglee.github.io/ku-sejong-fare-public/app/)

2026년 12월 27일 학생총회 당일의 신청과 후원 과정을 재현했습니다. 설치나 가입 없이 한 화면에서 재학생과 졸업생 역할을 바꿔 가며 직접 참여할 수 있습니다.

1. **재학생**으로 샘플 증빙과 가상 계좌를 사용해 비용을 신청합니다.
2. **졸업생**으로 신청 글을 확인하고 전액 또는 일부 금액을 선택해 응원을 남깁니다. 분할 후원이라면 다음 졸업생이 남은 금액을 이어서 후원할 수 있습니다.
3. 다시 **재학생**으로 전환해 감사 인사를 남깁니다. ‘선후배가 나눈 마음’에서는 실제 신청 글과 응원, 감사 인사를 여섯 건 연달아 읽을 수 있습니다. **방명록** 한 장에 선배님 세 분의 후원 횟수와 응원 글 여섯 개를 담았습니다.

체험판에서 입력한 내용은 브라우저 메모리에서만 처리하며 새로고침하면 사라집니다. 운영 서버에 연결하지 않으며 실제 인증이나 결제·송금은 이루어지지 않습니다.

### [12단계 서비스 흐름 보기](https://yoondonglee.github.io/ku-sejong-fare-public/)

[흐름도 크게 보기](docs/flow/overview.png) · [선후배 대화 원본 보기](docs/screenshots/support-371.png)

교통비 신청 **#371 · 20,200원**이 후원과 감사 인사로 이어지는 과정을 담았습니다. 원하는 단계부터 시작해 휴대폰 화면을 누르거나 키보드 방향키로 이동할 수 있습니다. 8단계에서 잔액이 남는 경로를 선택하면 다음 후원자의 금액 선택 화면으로 돌아갑니다.

[![재학생의 가입과 비용 신청, 졸업생의 후원 예약과 송금, 입금 확인과 감사 인사를 담은 모바일 화면 12개와 분할 후원 경로](docs/flow/overview.png)](https://yoondonglee.github.io/ku-sejong-fare-public/)

5·11·12단계는 운영 사이트에서 캡처했습니다. 11단계에는 참여자의 공개 동의를 받은 신청 글과 응원, 감사 인사가 담겨 있습니다. 나머지 단계는 실제 서비스 코드를 로컬에서 실행해 재현했습니다. 분할 후원 경로는 기능 설명용이며 프로토타입에서 신청이나 송금이 실행되지는 않습니다.

## 서비스 종료 화면

[![12월 29일 종료 화면과 참여 통계](docs/screenshots/desktop.png)](docs/screenshots/desktop.png)

‘응원의 손길’은 완료된 신청 수입니다. 한 학생이 두 건을 지원받으면 두 건으로, 두 동문이 한 신청을 나눠 후원하면 한 건으로 셉니다.

12월 30일에 추가한 [운영 결과 보고서](docs/screenshots/report.png)는 홈에서 기본으로 접혀 있습니다. [보고서 컴포넌트](src/home/AssemblyResults.vue)에서 금액과 건수 전환, 일별 방문 집계를 확인할 수 있습니다.

## 프로젝트 구조

**[소스코드 안내에서 폴더별 파일과 테스트 찾기](src/README.md)**

분할 후원이 어떻게 처리되는지 보려면 [금액 선택](src/funding/FundingAmount.vue) → [예약 요청](src/funding/useRecordActions.ts) → [서버 입력 검사](supabase/functions/fare/commands.ts) → [잔액과 예약 처리](supabase/migrations/202612240041_shared_funding.sql) → [검증 코드](tests/funding.test.mjs) 순서로 읽어 보세요.

| 위치 | 담당 기능 | 먼저 볼 파일 |
| --- | --- | --- |
| [src/](src/README.md) | Vue 화면, 로그인 상태, 신청·후원·신고, 판독 규칙 | [main.ts](src/main.ts) · [App.vue](src/App.vue) · [api.ts](src/api.ts) |
| [supabase/](supabase) | Edge API에서 권한과 입력을 확인하고 PostgreSQL에서 신청·예약을 처리 | [handler.ts](supabase/functions/fare/handler.ts) · [마이그레이션](supabase/migrations) |
| [services/](services) | 이미지 판독과 계정·계좌 안내 메일 발송 | [service.py](services/worker/service.py) · [AccountMail.gs](services/mail/AccountMail.gs) |
| [functions/](functions) | Cloudflare Pages에서 계정 안내용 본인 확인과 방문 집계 | [account-notice.js](functions/api/account-notice.js) |
| [public/](public) | 학교 로고, 글꼴, 이미지 변환기, 호스팅 규칙 | [_headers](public/_headers) · [_redirects](public/_redirects) |
| [tools/](tools) | 로컬 데모 서버, 빌드, DB 명세 생성 | [server.mjs](tools/demo/server.mjs) · [generate.mjs](tools/database/generate.mjs) |
| [tests/](tests) | 화면 동작, DB 제약, API와 판독기 검증 | [ui.mjs](tests/ui.mjs) · [db.test.mjs](tests/db.test.mjs) |
| [.github/](.github/workflows) | 자동 검사와 모바일 체험판·서비스 흐름·대시보드 배포 | [ci.yml](.github/workflows/ci.yml) · [pages.yml](.github/workflows/pages.yml) |
| [docs/](docs) | 아키텍처, API, DB 명세, 모바일 체험판, 서비스 흐름과 [운영 대시보드](https://yoondonglee.github.io/ku-sejong-fare-public/dashboard/) | [구조도](docs/ARCHITECTURE.md) · [체험판 코드](docs/app/) · [화면 흐름](https://yoondonglee.github.io/ku-sejong-fare-public/) |

실행 명령과 의존성은 [package.json](package.json), 개발 서버와 빌드 설정은 [vite.config.ts](vite.config.ts), 필요한 환경 변수는 [.env.example](.env.example)에 있습니다.

## 기술 문서

| 문서 | 바로 가기 |
| --- | --- |
| [소스코드 안내](src/README.md) | [기능별 시작점](src/README.md#기능별-시작점) · [화면과 판독](src/README.md#화면과-판독) · [서버와 데이터](src/README.md#서버와-데이터) · [테스트](src/README.md#테스트) |
| [시스템 아키텍처](docs/ARCHITECTURE.md) | [기능별 코드](docs/ARCHITECTURE.md#코드-구조) · [테스트와 CI](docs/ARCHITECTURE.md#회귀-검사와-ci) · [구조도 PDF](docs/architecture/architecture.pdf) |
| [Edge API](docs/API.md) | [요청과 응답](docs/API.md#공통) · [분할 후원](docs/API.md#분할-후원-041) · [총회 이야기](docs/API.md#총회-이야기-042) |
| [DB 설계와 데이터 관리](docs/DATABASE.md) | [현행 관계도](docs/database/erd.svg) · [정규화 검토](docs/DATABASE.md#정규화-검토) · [비용 항목 분리 실험](docs/DATABASE.md#비용-항목-분리-실험) |
| [테이블 명세](docs/database/tables.md) | 열, 제약 조건, 인덱스, 접근 권한과 조회용 뷰 |

## 로컬에서 보기

### 모바일 체험판만 실행하기

저장소 최상위 폴더에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행한 뒤 [모바일 체험판](http://127.0.0.1:8000/docs/app/)을 엽니다. 첫 화면에서 운영 사이트의 붓글씨가 재생됩니다. **다시 쓰기**를 누르면 첫 획부터 낙관까지 다시 볼 수 있습니다. 기기에서 동작 줄이기를 켜면 완성된 글씨가 바로 나타납니다. [대화와 방명록](docs/app/community.js)은 공개된 대화 여섯 건으로 구성했습니다. 운영 방명록에서 같은 선배님의 글로 확인된 응원만 묶고, 후원 횟수는 이 여섯 건 안에서 집계합니다. 아래의 개발 서버는 따로 실행할 필요가 없습니다.

### 전체 서비스 개발 서버 실행하기

Node 22.22.3과 npm 기준입니다. nvm을 쓰면 프로젝트 폴더에서 다음과 같이 실행합니다.

```sh
nvm use
npm ci
npm run dev
```

[http://127.0.0.1:5173/](http://127.0.0.1:5173/)을 엽니다. 다른 포트가 표시되면 터미널 주소를 따릅니다. .env 설정은 필요 없습니다. 실제 비밀번호·사진·계좌를 입력하지 마세요. Vite 개발 서버 안의 PGlite가 동일한 PostgreSQL 마이그레이션과 가상 시드를 사용합니다. 같은 서버에 접속한 모든 탭에서 데이터를 공유하고 탭별로 역할을 바꿀 수 있습니다. 서버를 재시작하면 초기화됩니다. 개발 서버를 인터넷에 공개하지 마세요.

[신청 마감](http://127.0.0.1:5173/?preview=cutoff)과 [후원 종료](http://127.0.0.1:5173/?preview=closing) 화면은 [마감 상태별 동작](#마감-상태별-화면-동작)에 따라 전환됩니다.

### 선후배의 만남 미리보기

모바일 하단이나 PC 상단에서 [선후배의 만남](http://127.0.0.1:5173/stories)을 선택합니다. 선배님들의 방명록 아래에 학생들의 총회 이야기가 있습니다. **이야기 더 보기**를 누르면 모바일은 3개씩, 태블릿과 PC는 6개씩 아래에 이어서 표시합니다. 카풀은 홈의 **카풀 모집 → 게시판**에서 이용합니다.

홈의 **학생들의 총회 이야기 → 전체 보기**로도 들어갈 수 있습니다. **학생 A로 체험하기 → 사진 올리기 → 예시 사진 2장 넣기**로 가상 게시물을 작성할 수 있습니다. 같은 브라우저의 같은 주소에서 다른 탭을 열어 동문 역할로 확인하세요. 작성자와 관리자 역할에서 글을 삭제할 수 있습니다.

데모에 올린 사진과 글은 브라우저 저장소(IndexedDB)에 남습니다. 서버를 재시작해도 유지되므로 예시 자료만 사용하세요. 자동 검사는 `node tests/stories-ui.mjs`로 실행합니다.

### 회원가입과 자격 인증 미리보기

상단 **DEMO → 회원가입 · 자격 인증 체험** 또는 데모 관리자 화면의 **운영 통계**에서 [재학생](http://127.0.0.1:5173/demo-verify?role=student)과 [졸업생](http://127.0.0.1:5173/demo-verify?role=alumni)의 인증 화면을 비교합니다. **처음부터**를 누르면 회원가입에서 참여 유형을 고르고 이메일을 확인합니다. 졸업생은 가입 완료 후 바로 후원할 수 있습니다. 데모에서는 실제 메일을 발송하지 않습니다. 재학생 학적 인증을 체험하려면 **가상 정보·증빙 채우기**를 누르고 필수 동의 후 심사를 요청하세요.

재학생 화면 상단에서 심사 대기, 보완 요청, 인증 완료를 바로 선택할 수 있습니다. 이 미리보기에서는 입력한 정보나 사진을 전송하지 않고 심사 대기열과 집계도 변경하지 않습니다. 마지막 단계에서 **계속하기**를 누르면 이 탭이 인증된 학생 A 또는 동문 A로 전환됩니다.

### 전액과 분할 후원 체험

1. 데모에서 **동문 A**로 전환하고 [분할 후원 예시 신청](http://127.0.0.1:5173/fare?request=94)을 엽니다. 초기 금액은 18,000원입니다.
2. 5,000원을 입력하고 **후원하기 → 계좌 확인하기 → 송금 완료 표시 → 가상 송금 완료**를 선택합니다. 데모에서 실제 송금은 하지 마세요.
3. **동문 B**로 바꿔 같은 신청에서 나머지 13,000원을 후원합니다. 같은 신청은 한 번에 한 명씩 예약합니다. 첫 단계에서 전액을 선택하면 한 번에 완료됩니다.
4. 학생은 실제 입금 내역을 확인하고 이상이 있으면 **내 요청 → 미입금·오류 신고**를 이용합니다. 일반적인 완료 건은 별도 수령 확인 없이 감사 인사를 남길 수 있습니다.

### 신청과 신고를 세 탭에서 확인하기

1. **학생 A** 탭에서 신청 항목, 공개할 내용, 데모 계좌와 동의 내용을 확인하고 신청합니다. 학적 인증부터 체험하려면 학생 B를 선택합니다.
2. **동문 A** 탭에서 매칭 대기 건의 증빙을 확인하고 신고합니다. 신고가 접수되면 새 예약이 중지됩니다.
3. **관리자** 탭에서 신청 신고를 찾아 검토합니다. 신고를 기각한 뒤 동문 탭을 새로고침해 다시 예약할 수 있는지 확인합니다. 송금 후 미입금 신고는 별도 절차입니다.

### R2 비용 보호 시연

관리자 화면에서 **데모 · 읽기 80% 잠금 체험**을 누릅니다. 학생 탭에서 새로고침하면 새 증빙 제출이 중단됩니다. 관리자 탭을 새로고침해도 잠금은 유지됩니다. 모의 소유자가 85%까지 추가 사용을 승인한 뒤 학생 화면을 갱신하면 다시 제출할 수 있습니다. 개발 서버 재시작 시 시드가 초기화됩니다.

데모는 사용량을 모의로 계산합니다. 운영 증빙에 쓰는 R2와 총회 이야기 사진에 쓰는 Supabase Storage는 별도 저장소입니다.

## 검사와 빌드

[회귀 검사 안내](docs/ARCHITECTURE.md#회귀-검사와-ci)에서 Python, PostgreSQL, 브라우저 준비 방법과 기능별 검사 목록을 확인하세요. [GitHub Actions](.github/workflows/ci.yml)도 같은 세 묶음을 실행합니다.

```sh
npm run verify          # 아래 세 묶음을 순서대로 실행
npm run verify:core     # Node 커버리지, DB 문서·생명주기, Deno, Python
npm run test:pg         # 임시 PostgreSQL에서 동시 예약과 분할 후원 등 확인
npm run verify:ui       # Vue 타입 검사, 가상 설정 빌드, 마감 전환과 데모
```

- 빠르게 확인할 때는 `npm test`로 Node 검사만, `npm run ui`로 기본 데모 시나리오만 실행할 수 있습니다. 기존 위치 계산 테스트는 참고 자료에만 있고 앱에서 불러오지 않습니다.
- DB 명세와 전체 ERD를 점검할 때는 `npm run test:db`를 사용합니다. [데이터베이스 안내](docs/DATABASE.md)에 갱신 방법이 있습니다.
- `npm run build`의 산출물은 `dist`입니다. 운영 빌드에는 역할 전환용 가상 계정과 모의 인증 구현이 없습니다. 설정이 없으면 접수가 잠깁니다. 개발 서버의 `/api`는 운영 연결에 사용하지 않습니다.
- `npm run build:ci`는 가상 설정으로 `tmp/ci-build`에 생성합니다. 이 결과물은 마감 화면 검사용입니다.

### GitHub Pages 배포

[Pages 배포 워크플로](.github/workflows/pages.yml)는 공개 저장소의 `main`에서 관련 화면이나 배포 설정이 바뀌면 [모바일 체험판](docs/app/index.html)을 `/app/`에, 12단계 서비스 흐름을 사이트 첫 화면에 배포합니다. 대화 원본 6건과 운영 결과 보고서, [공개용 대시보드](docs/dashboard/index.html)도 함께 배포합니다. 대시보드는 집계 시점의 정적 자료로, HTML 파일 하나만 저장해 오프라인에서도 열 수 있습니다. 별도 서버나 서비스 인증 정보가 필요하지 않습니다.

처음에는 `YoondongLEE/ku-sejong-fare-public`에 공개본을 올린 뒤, 관리자 계정으로 GitHub CLI에 로그인한 상태에서 `bash tools/enable-pages.sh`를 실행하면 Pages가 활성화되고 첫 배포가 시작됩니다. 웹에서 설정하려면 **Settings → Pages → Source → GitHub Actions**를 선택한 뒤 **Actions → Mobile prototype → Run workflow**를 실행하세요.

## 마감 상태별 화면 동작

| 조건 | 홈 화면 | 공통 메뉴 |
| --- | --- | --- |
| 신청 기한 경과, 새 후원 예약 가능 | [신청 마감](http://127.0.0.1:5173/?preview=cutoff) | 후원하기 |
| 신청 기한 경과, 새 후원 예약 중지 또는 정식 마감 확정 | [후원 종료](http://127.0.0.1:5173/?preview=closing) | 나눈 마음 |

미리보기 주소는 로컬 개발 서버에서만 사용합니다. 후원 예약 중지로 종료 화면을 표시해도 서버의 마감 시각과 파기 일정은 설정되지 않습니다. 정식 마감 전 예약을 재개하면 신청 마감 화면으로 돌아갑니다.

[종료 화면](src/home/ClosingHome.vue)에서 운영 결과 보고서 아래 ‘감사 인사’를 펼치면 [편지 이미지](src/assets/hanyun-letter.webp)가 표시됩니다. [대체 텍스트](src/assets/closing-letter.txt)와 [제작자·저작권 표기](src/home/ServiceCredits.vue)도 이 화면에 포함됩니다.

모바일 메뉴는 두 상태 모두 다섯 칸을 같은 너비로 표시합니다. ‘나눈 마음’을 선택하면 홈의 ‘선후배가 나눈 마음’ 전체 보기가 열립니다.

### 서버 연결 설정

- 판독 워커의 `SCAN_ENDPOINT`와 Apps Script 속성 `mailEndpoint`에는 자체 API의 HTTPS 주소에 각각 `/scan`과 `/accountMail`을 붙여 설정합니다. 주소가 없으면 요청하지 않습니다.
- 외부에서 총회 사진을 불러오려면 [보안 헤더](public/_headers)의 `img-src`에서 `api.example.invalid`를 해당 프로젝트 호스트로 교체합니다.

### 누적 방문 표시

[집계 함수](functions/api/visits.js)는 Cloudflare Pages의 `VITE_ORIGIN`, `VISIT_SUPABASE_ORIGIN`(프로젝트의 HTTPS 원본 주소), `VISIT_PUBLISHABLE_KEY`(공개용 키)를 읽습니다. 운영 설정은 포함하지 않습니다. 로컬 데모와 GitHub Pages는 운영 방문 수를 변경하지 않습니다. 글꼴 일부는 [나눔명조](public/nanum-myeongjo-license.txt)와 [Pretendard](public/home-fonts/credits-license.txt)의 글자 집합을 줄여 먼저 불러옵니다.

## 공개 범위와 권리

### 이 저장소에 담긴 내용

- 고려대학교 세종캠퍼스 학생총회 참석 비용 지원 서비스의 화면, 서버 함수, 판독기, SQL 마이그레이션과 회귀 검사입니다. 개인이 자발적으로 제작한 비공식 서비스입니다.
- 학교 로고는 유지하고 포스터·피켓·학적 예시 원본은 제외했습니다. 로컬에서는 해당 자료 열기 버튼이 숨겨집니다. 회원별 운영 기록, 내부 검토 자료, 설정 파일, 배포용 명령과 원본 통계 파일은 포함하지 않습니다.
- 판독기 호출자를 검증하는 두 값은 서버 환경 변수 `SCAN_SERVICE_EMAIL`과 `SCAN_SERVICE_SUB`로 분리했습니다. 두 항목이 설정돼야 호출자 검증을 통과할 수 있습니다. 로컬 검사는 해당 클라우드 계정에 접근하지 않습니다.

### 제작자와 외부 자료

서비스 기획·제작 | 빅데이터전공 19학번 이윤동<br>
© 2026 YOONDONG LEE

자체 제작 부분에 별도의 오픈소스 라이선스를 부여하지 않았습니다. 학교 로고, 총회 포스터와 피켓, 학적 안내 화면, 이용자 게시물과 외부 제공 자료의 권리는 각 권리자에게 있습니다. 이 저장소의 공개 범위에는 외부 자료에 대한 별도 재사용 허락이 포함되지 않습니다.

[나눔명조](public/nanum-myeongjo-license.txt)와 [나눔손글씨 펜](public/nanum-pen-script-license.txt)의 라이선스를 함께 제공합니다. Pretendard, Lucide, OCR 및 HEIF 도구를 비롯한 외부 라이브러리에는 각 배포본의 라이선스가 적용됩니다. 의존성 버전은 [잠금 파일](package-lock.json)을 참조하세요.
