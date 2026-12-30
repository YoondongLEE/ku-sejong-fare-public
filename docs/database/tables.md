# fare 스키마 명세서

![회원, 신청, 신고, 증빙, 판독, 게시물과 운영 통계로 분류한 32개 테이블](../overview/catalog.png)

[구조와 생명주기](../DATABASE.md) · [관계도](erd.svg) · [생성 코드](../../tools/database/generate.mjs)

[마이그레이션](../../supabase/migrations) 47개를 `202612300002_visit_history.sql`까지 빈 PGlite에 적용했다. 테이블 32개 · 뷰 2개 · 열 195개 · 외래 키 25개를 확인했다.

각 표의 NULL은 DB가 NULL을 허용하는지 나타낸다. 기본값의 — 표시는 명시적인 기본값이 없다는 뜻이다. PK·UNIQUE 제약으로 자동 생성된 인덱스는 제약에만 표시했다. 업무상 추가 조건은 API 함수와 [생명주기](../DATABASE.md)에서 확인한다.

| 영역 | 테이블 |
| --- | --- |
| 행사와 회원 | [events](#events) · [profiles](#profiles) · [verifications](#verifications) · [attendance](#attendance) · [notifications](#notifications) |
| 신청과 후원 | [fare_requests](#fare_requests) · [reservations](#reservations) · [consents](#consents) · [refund_terms](#refund_terms) · [refund_acceptances](#refund_acceptances) |
| 계좌와 신고 | [payout_accounts](#payout_accounts) · [dispute_accounts](#dispute_accounts) · [disputes](#disputes) · [request_reports](#request_reports) · [account_mail](#account_mail) |
| 증빙과 삭제 | [evidence](#evidence) · [seen_images](#seen_images) · [deletion_jobs](#deletion_jobs) |
| 자동 판독 | [scan_state](#scan_state) · [scan_work](#scan_work) · [vision_consent](#vision_consent) · [vision_control](#vision_control) · [vision_counts](#vision_counts) |
| 이동과 게시물 | [carpools](#carpools) · [taxi_groups](#taxi_groups) · [taxi_shares](#taxi_shares) · [taxi_receipts](#taxi_receipts) · [assembly_posts](#assembly_posts) |
| 운영과 통계 | [audit_log](#audit_log) · [final_report](#final_report) · [r2_daily](#r2_daily) · [r2_limits](#r2_limits) |

## 접근 경계

아래 결과는 로컬 역할에 부여된 권한을 기준으로 한다. 스키마 USAGE와 테이블의 SELECT·INSERT·UPDATE·DELETE 중 하나 이상을 함께 가진 역할을 ‘직접 권한’에 표시한다. 행 수준 보안(RLS) 활성화 여부는 따로 표시한다. 운영 환경의 추가 권한은 포함하지 않는다.

| public 함수 | SECURITY DEFINER | anon | authenticated | service_role |
| --- | --- | --- | --- | --- |
| `fare_account_mail` | 예 | 차단 | 차단 | 허용 |
| `fare_api` | 예 | 차단 | 차단 | 차단 |
| `fare_guard` | 예 | 차단 | 차단 | 허용 |
| `fare_ocr` | 예 | 차단 | 차단 | 허용 |
| `fare_stories` | 예 | 차단 | 차단 | 허용 |
| `fare_vision` | 예 | 차단 | 차단 | 허용 |

## 조회용 뷰

### scan_pending

```sql
SELECT p.id AS ref,
    t.kind,
    t.id,
    t.created,
    t.details,
    files.ids,
    files.duplicate,
    files.obj
   FROM ((( SELECT 'verify'::text AS kind,
            v.owner,
            NULL::integer AS id,
            v.created,
            (v.details || jsonb_build_object('known', (v.member IS NOT NULL), 'role', u.role, 'conflict', (EXISTS ( SELECT
                   FROM profiles h
                  WHERE (h.member = v.member))))) AS details
           FROM (verifications v
             JOIN profiles u ON ((v.owner = u.uid)))
          WHERE (v.status = 'REVIEW'::text)
        UNION ALL
         SELECT 'attendance'::text,
            a.owner,
            NULL::integer,
            a.created,
            NULL::jsonb
           FROM attendance a
          WHERE (a.status = 'REVIEW'::text)
        UNION ALL
         SELECT 'request'::text,
            r.owner,
            r.id,
            r.created,
            jsonb_build_object('legs', r.legs, 'status', r.status) AS jsonb_build_object
           FROM fare_requests r
          WHERE (r.status = 'REVIEW'::text)) t
     JOIN profiles p ON ((p.uid = t.owner)))
     CROSS JOIN LATERAL ( SELECT array_agg(m.obj ORDER BY m.obj) AS ids,
            (array_agg(m.obj ORDER BY m.obj))[1] AS obj,
            bool_or(((m.digest IS NULL) OR (EXISTS ( SELECT
                   FROM seen_images h
                  WHERE ((h.digest = m.digest) AND (h.obj <> m.obj)))))) AS duplicate
           FROM evidence m
          WHERE ((m.owner = t.owner) AND (m.kind = t.kind) AND (NOT (m.req IS DISTINCT FROM t.id)) AND (NOT m.blocked))) files)
  WHERE (files.obj IS NOT NULL);
```

### visible_evidence

```sql
SELECT evidence.obj,
    evidence.owner,
    evidence.kind,
    evidence.req,
    evidence.digest,
    evidence.blocked,
    evidence.slot
   FROM evidence
UNION ALL
 SELECT m.obj,
    q.owner,
    'request'::text AS kind,
    q.id AS req,
    m.digest,
    m.blocked,
    (1)::smallint AS slot
   FROM ((taxi_shares s
     JOIN fare_requests q ON ((q.id = s.req)))
     JOIN evidence m ON (((m.obj = s.receipt) AND (m.kind = 'taxi'::text))))
  WHERE s.proof_live;
```

## 행사와 회원

### events

행사 일정과 기능별 허용 설정 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 불가 | — | 단일 행사 키 |
| `starts` | `timestamp with time zone` | 허용 | — | 접수·예약 시작 시각 |
| `closes` | `timestamp with time zone` | 허용 | — | 신규 신청 마지막 허용 시각 |
| `deadline` | `timestamp with time zone` | 허용 | — | 후원 마감 기준 시각 |
| `purge` | `timestamp with time zone` | 허용 | — | 후원 마감에 연동되는 정리 기준 시각 |
| `notice` | `text` | 허용 | — | 행사 안내 |
| `venue` | `text` | 허용 | — | 총회 장소 |
| `contact` | `text` | 허용 | — | 운영 문의처 |
| `policy` | `text` | 허용 | — | 이용 안내 및 정책 |
| `cap` | `integer` | 허용 | — | 구버전 한도 설정 |
| `intake` | `boolean` | 허용 | `false` | 등록·신규 접수 허용 |
| `booking` | `boolean` | 허용 | `false` | 후원 예약 허용 |
| `sharing` | `boolean` | 허용 | `false` | 계좌 공개 허용 |
| `uploads` | `integer` | 허용 | `0` | 증빙 업로드 준비 누계 |
| `budget` | `integer` | 허용 | `6000` | 증빙 업로드 허용 건수 |

- `events_cap_check` · `CHECK (((cap >= 1) AND (cap <= 1000000)))`
- `events_id_check` · `CHECK ((id = 1))`
- `events_pkey` · `PRIMARY KEY (id)`
- `close_schedule` · `CREATE TRIGGER close_schedule BEFORE UPDATE OF deadline ON fare.events FOR EACH ROW EXECUTE FUNCTION set_purge()`

[목차로 돌아가기](#fare-스키마-명세서)

### profiles

Firebase 계정과 서비스 역할 연결 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `uid` | `text` | 불가 | — | Firebase 사용자 식별자 |
| `id` | `uuid` | 허용 | `gen_random_uuid()` | 심사 등에 사용하는 회원 참조 번호 |
| `email_key` | `text` | 불가 | — | 이메일 대조용 HMAC |
| `role` | `text` | 불가 | — | 회원 권한 구분 |
| `member` | `text` | 허용 | — | 승인된 학번 대조용 HMAC |

- `profiles_role_check` · `CHECK ((role = ANY (ARRAY['student'::text, 'alumni'::text, 'admin'::text])))`
- `profiles_pkey` · `PRIMARY KEY (uid)`
- `profiles_id_key` · `UNIQUE (id)`
- `profiles_member_key` · `UNIQUE (member)`

[목차로 돌아가기](#fare-스키마-명세서)

### verifications

회원별 최신 학적·동문 심사 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `owner` | `text` | 불가 | — | 심사 대상 회원 |
| `status` | `text` | 불가 | — | 심사 상태 |
| `details` | `jsonb` | 허용 | — | 검토 중인 소속·성명 등 제출 정보 |
| `member` | `text` | 허용 | — | 검토 중인 학번 대조용 HMAC |
| `reason` | `text` | 허용 | — | 판정 사유 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 심사 접수 시각 |

- `verifications_owner_fkey` · `FOREIGN KEY (owner) REFERENCES profiles(uid)`
- `verifications_pkey` · `PRIMARY KEY (owner)`

[목차로 돌아가기](#fare-스키마-명세서)

### attendance

회원별 참석 심사 기록 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `owner` | `text` | 불가 | — | 참석 확인 대상 |
| `status` | `text` | 불가 | — | 참석 심사 상태 |
| `reason` | `text` | 허용 | — | 판정 사유 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 심사 접수 시각 |

- `attendance_owner_fkey` · `FOREIGN KEY (owner) REFERENCES profiles(uid)`
- `attendance_pkey` · `PRIMARY KEY (owner)`

[목차로 돌아가기](#fare-스키마-명세서)

### notifications

회원별 알림 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `owner` | `text` | 불가 | — | 수신 회원 |
| `message` | `text` | 허용 | — | 화면에 표시할 알림 내용 |

- `notifications_owner_fkey` · `FOREIGN KEY (owner) REFERENCES profiles(uid)`
- `notifications_pkey` · `PRIMARY KEY (owner)`

[목차로 돌아가기](#fare-스키마-명세서)

## 신청과 후원

### fare_requests

비용 신청 한 건과 현재 처리 상태 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 불가 | `nextval('fare_requests_id_seq'::regclass)` | 신청 번호 |
| `owner` | `text` | 불가 | — | 신청 회원 |
| `direction` | `text` | 불가 | — | 오는 길·귀가·식비·숙박비 구분 |
| `legs` | `jsonb` | 허용 | — | 이용 내역과 항목별 금액 |
| `amount` | `integer` | 불가 | — | 총 신청액(원) |
| `status` | `text` | 불가 | — | 신청 상태 |
| `reason` | `text` | 허용 | — | 처리 사유 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 신청 기준 시각 |
| `posting` | `jsonb` | 허용 | — | 신청자가 공개한 정보와 메시지 |
| `reported` | `boolean` | 불가 | `false` | 신청 신고 처리 중 여부 |
| `thanks` | `text` | 허용 | — | 감사 인사 |
| `account_version` | `integer` | 불가 | `0` | 현재 계좌 버전 |
| `multi_at` | `timestamp with time zone` | 허용 | — | 분할 후원 허용 시각 |

- `fare_requests_amount_check` · `CHECK ((amount > 0))`
- `fare_requests_direction_check` · `CHECK ((direction = ANY (ARRAY['오는 길'::text, '귀가'::text, '식비'::text, '숙박비'::text])))`
- `fare_requests_status_check` · `CHECK ((status = ANY (ARRAY['REVIEW'::text, 'NEEDS_CHANGES'::text, 'OPEN'::text, 'RESERVED'::text, 'REVEALED'::text, 'SENT'::text, 'RECEIVED'::text, 'DISPUTED'::text, 'UNMATCHED'::text, 'CANCELLED'::text])))`
- `fare_requests_owner_fkey` · `FOREIGN KEY (owner) REFERENCES profiles(uid)`
- `fare_requests_pkey` · `PRIMARY KEY (id)`
- `fare_requests_by_owner` · `CREATE INDEX fare_requests_by_owner ON fare.fare_requests USING btree (owner, id)`
- `clear_dispute_account` · `CREATE TRIGGER clear_dispute_account AFTER UPDATE OF status ON fare.fare_requests FOR EACH ROW EXECUTE FUNCTION clear_dispute_account()`
- `taxi_status` · `CREATE TRIGGER taxi_status AFTER UPDATE OF status ON fare.fare_requests FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION on_taxi_status()`

[목차로 돌아가기](#fare-스키마-명세서)

### reservations

신청별 후원 예약과 송금 표시 이력 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 불가 | `gen_random_uuid()` | 예약 식별자 |
| `req` | `integer` | 허용 | — | 후원 대상 신청 |
| `sponsor` | `text` | 허용 | — | 후원 회원 |
| `expires` | `timestamp with time zone` | 허용 | — | 선점 만료 시각 |
| `seen` | `timestamp with time zone` | 허용 | — | 계좌 열람 시각 |
| `active` | `boolean` | 허용 | `true` | 현재 예약 점유 여부 |
| `posting` | `jsonb` | 허용 | — | 공개할 후원자 정보와 응원글 |
| `sponsor_identity` | `jsonb` | 허용 | — | 후원자 소개 정보 |
| `sponsor_consent_at` | `timestamp with time zone` | 허용 | — | 정보 제공 동의 시각 |
| `sponsor_consent_version` | `text` | 허용 | — | 후원자 동의 문안 버전 |
| `sponsor_saved_at` | `timestamp with time zone` | 허용 | — | 후원자 정보 저장 시각 |
| `account_preapproved` | `boolean` | 불가 | `false` | 신청 시 계좌 제공에 미리 동의했는지 여부 |
| `sent_at` | `timestamp with time zone` | 허용 | — | 송금 완료로 기록한 시각 |
| `fix_reason` | `text` | 허용 | — | 계좌 수정 요청 사유 |
| `corrected_key` | `uuid` | 허용 | — | 계좌 수정 처리 키 |
| `portion` | `integer` | 허용 | — | 분할 예약액(원), 기존 전액 예약은 NULL 가능 |
| `paid_version` | `integer` | 허용 | — | 송금 처리 시 계좌 버전 |

- `reservations_fix_reason_check` · `CHECK ((fix_reason = ANY (ARRAY['number'::text, 'bank'::text, 'holder'::text, 'missing'::text])))`
- `reservations_portion_check` · `CHECK ((portion > 0))`
- `reservations_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id)`
- `reservations_sponsor_fkey` · `FOREIGN KEY (sponsor) REFERENCES profiles(uid)`
- `reservations_pkey` · `PRIMARY KEY (id)`
- `funded_parts` · `CREATE INDEX funded_parts ON fare.reservations USING btree (req) WHERE (portion IS NOT NULL)`
- `one_offer` · `CREATE UNIQUE INDEX one_offer ON fare.reservations USING btree (req) WHERE active`
- `one_sponsor` · `CREATE UNIQUE INDEX one_sponsor ON fare.reservations USING btree (sponsor) WHERE active`
- `queue_account_mail` · `CREATE TRIGGER queue_account_mail AFTER UPDATE OF fix_reason, active, sent_at ON fare.reservations FOR EACH ROW EXECUTE FUNCTION queue_account_mail()`

[목차로 돌아가기](#fare-스키마-명세서)

### consents

기존 예약별 계좌 제공 동의 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `rid` | `uuid` | 불가 | — | 동의 대상 예약 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 동의 시각 |

- `consents_rid_fkey` · `FOREIGN KEY (rid) REFERENCES reservations(id)`
- `consents_pkey` · `PRIMARY KEY (rid)`

[목차로 돌아가기](#fare-스키마-명세서)

### refund_terms

반환 조건별 안내 원문 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `version` | `text` | 불가 | — | 반환 조건 버전 |
| `wording` | `text` | 불가 | — | 기본 반환 조건 문구 |
| `expense_wording` | `text` | 허용 | — | 식비·숙박비 반환 조건 문구 |

- `refund_terms_pkey` · `PRIMARY KEY (version)`

[목차로 돌아가기](#fare-스키마-명세서)

### refund_acceptances

신청과 예약 과정의 동의 기록 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `actor` | `text` | 불가 | — | 동의한 회원 |
| `action_key` | `uuid` | 불가 | — | 동의 작업 중복 방지 키 |
| `req` | `integer` | 불가 | — | 대상 신청 |
| `rid` | `uuid` | 허용 | — | 예약과 연결된 동의의 예약 번호 |
| `amount` | `integer` | 불가 | — | 동의 당시 금액(원) |
| `version` | `text` | 불가 | — | 적용한 반환 조건 버전 |
| `accepted_at` | `timestamp with time zone` | 불가 | — | 동의 시각 |
| `publication` | `text` | 허용 | — | 신청 정보 공개 동의 구분 |
| `account_consent` | `text` | 허용 | — | 계좌 제공 동의 구분 |
| `expense_kind` | `text` | 허용 | — | 동의 대상 비용 종류 |

- `refund_acceptances_amount_check` · `CHECK ((amount > 0))`
- `refund_acceptances_expense_kind_check` · `CHECK ((expense_kind = ANY (ARRAY['식비'::text, '숙박비'::text])))`
- `refund_acceptances_actor_fkey` · `FOREIGN KEY (actor) REFERENCES profiles(uid)`
- `refund_acceptances_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id) ON DELETE CASCADE`
- `refund_acceptances_rid_fkey` · `FOREIGN KEY (rid) REFERENCES reservations(id) ON DELETE CASCADE`
- `refund_acceptances_version_fkey` · `FOREIGN KEY (version) REFERENCES refund_terms(version)`
- `refund_acceptances_pkey` · `PRIMARY KEY (actor, action_key)`
- `refund_acceptances_rid_key` · `UNIQUE (rid)`
- `refund_acceptances_req` · `CREATE INDEX refund_acceptances_req ON fare.refund_acceptances USING btree (req)`

[목차로 돌아가기](#fare-스키마-명세서)

## 계좌와 신고

### payout_accounts

후원자 송금용 계좌 암호문 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `req` | `integer` | 불가 | — | 신청 번호 |
| `cipher` | `text` | 불가 | — | 송금에 필요한 계좌 정보 암호문 |

- `payout_accounts_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id)`
- `payout_accounts_pkey` · `PRIMARY KEY (req)`

[목차로 돌아가기](#fare-스키마-명세서)

### dispute_accounts

미해결 송금 신고 확인용 보관본 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `req` | `integer` | 불가 | — | 신청 번호 |
| `cipher` | `text` | 불가 | — | 신고 대응용 계좌 정보 암호문 |
| `consent_key` | `uuid` | 불가 | — | 보관 동의 작업 키 |
| `version` | `text` | 불가 | — | 보관 동의 문안 버전 |
| `consent_at` | `timestamp with time zone` | 불가 | — | 동의 시각 |
| `expires` | `timestamp with time zone` | 불가 | — | 이 보관본의 열람·정리 기한 |

- `dispute_accounts_check` · `CHECK ((expires > consent_at))`
- `dispute_accounts_cipher_check` · `CHECK ((length(cipher) > 0))`
- `dispute_accounts_version_check` · `CHECK ((version = ANY (ARRAY['dispute-account-v1'::text, 'dispute-account-v2'::text])))`
- `dispute_accounts_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id) ON DELETE CASCADE`
- `dispute_accounts_pkey` · `PRIMARY KEY (req)`

[목차로 돌아가기](#fare-스키마-명세서)

### disputes

예약별 미입금·송금 오류 처리 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `rid` | `uuid` | 불가 | — | 신고 대상 예약 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 신고 접수 시각 |
| `resolved` | `text` | 허용 | — | 처리 결과, NULL이면 미해결 |

- `disputes_rid_fkey` · `FOREIGN KEY (rid) REFERENCES reservations(id)`
- `disputes_pkey` · `PRIMARY KEY (rid)`

[목차로 돌아가기](#fare-스키마-명세서)

### request_reports

신청 내용 신고와 운영자 조치 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 불가 | `gen_random_uuid()` | 신고 번호 |
| `req` | `integer` | 불가 | — | 신고 대상 신청 |
| `reporter` | `text` | 불가 | — | 신고 회원 |
| `category` | `text` | 불가 | — | 신고 유형 |
| `detail` | `text` | 불가 | — | 신고 상세 설명 |
| `created` | `timestamp with time zone` | 불가 | `now()` | 신고 시각 |
| `resolution` | `text` | 허용 | — | 기각 또는 게시 중단 결과 |
| `resolved_at` | `timestamp with time zone` | 허용 | — | 조치 시각 |

- `request_reports_category_check` · `CHECK ((category = ANY (ARRAY['amount'::text, 'repeat'::text, 'route'::text, 'travel_date'::text, 'other'::text])))`
- `request_reports_detail_check` · `CHECK ((length(detail) <= 70))`
- `request_reports_resolution_check` · `CHECK ((resolution = ANY (ARRAY['dismiss'::text, 'remove'::text])))`
- `request_reports_reporter_fkey` · `FOREIGN KEY (reporter) REFERENCES profiles(uid)`
- `request_reports_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id) ON DELETE CASCADE`
- `request_reports_pkey` · `PRIMARY KEY (id)`
- `request_report_active` · `CREATE UNIQUE INDEX request_report_active ON fare.request_reports USING btree (req) WHERE (resolution IS NULL)`

[목차로 돌아가기](#fare-스키마-명세서)

### account_mail

계좌 수정 안내 메일 발송 대기열 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `rid` | `uuid` | 불가 | — | 수정 요청이 발생한 예약 |
| `delivery` | `uuid` | 불가 | `gen_random_uuid()` | 발송 식별자 |
| `due` | `timestamp with time zone` | 불가 | `clock_timestamp()` | 다음 처리 예정 시각 |
| `attempts` | `integer` | 불가 | `0` | 처리 시도 횟수 |

- `account_mail_rid_fkey` · `FOREIGN KEY (rid) REFERENCES reservations(id) ON DELETE CASCADE`
- `account_mail_pkey` · `PRIMARY KEY (rid)`
- `account_mail_delivery_key` · `UNIQUE (delivery)`

[목차로 돌아가기](#fare-스키마-명세서)

## 증빙과 삭제

### evidence

비공개 증빙 파일의 메타데이터 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `obj` | `uuid` | 불가 | — | 저장소 객체 식별자 |
| `owner` | `text` | 허용 | — | 제출 회원 |
| `kind` | `text` | 허용 | — | 파일 용도 |
| `req` | `integer` | 허용 | — | 연결된 신청 번호, SQL 외래 키 없음 |
| `digest` | `text` | 허용 | — | 중복 판별용 파일 지문 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 등록 시각 |
| `blocked` | `boolean` | 허용 | `false` | 열람 차단 여부 |
| `stored_bytes` | `integer` | 불가 | `850000` | 저장 용량(바이트) |
| `slot` | `smallint` | 허용 | — | 첨부 순서, 신청은 0번 현장 사진과 이후 항목별 증빙 |

- `evidence_stored_bytes_check` · `CHECK (((stored_bytes >= 1) AND (stored_bytes <= 850000)))`
- `evidence_owner_fkey` · `FOREIGN KEY (owner) REFERENCES profiles(uid)`
- `evidence_pkey` · `PRIMARY KEY (obj)`
- `evidence_lookup` · `CREATE INDEX evidence_lookup ON fare.evidence USING btree (owner, kind, req) WHERE (NOT blocked)`
- `hashes` · `CREATE INDEX hashes ON fare.evidence USING btree (digest)`

[목차로 돌아가기](#fare-스키마-명세서)

### seen_images

이미지 재사용 확인용 이력 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `obj` | `uuid` | 불가 | — | 원본 객체 식별자 |
| `digest` | `text` | 불가 | — | 이미지 대조용 지문 |
| `receipt_req` | `integer` | 허용 | — | 영수증과 연결된 신청 번호 |

- `seen_images_receipt_req_fkey` · `FOREIGN KEY (receipt_req) REFERENCES fare_requests(id) ON DELETE SET NULL`
- `seen_images_pkey` · `PRIMARY KEY (obj)`
- `seen_images_digest` · `CREATE INDEX seen_images_digest ON fare.seen_images USING btree (digest)`

[목차로 돌아가기](#fare-스키마-명세서)

### deletion_jobs

증빙 파일 삭제 대기열 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `obj` | `uuid` | 불가 | — | 삭제할 저장소 객체 식별자 |
| `due` | `timestamp with time zone` | 허용 | `now()` | 삭제 가능 시각 또는 재시도 시각 |
| `failures` | `integer` | 허용 | `0` | 삭제 실패 누계 |

- `deletion_jobs_pkey` · `PRIMARY KEY (obj)`

[목차로 돌아가기](#fare-스키마-명세서)

## 자동 판독

### scan_state

판독기 가동 설정과 누계 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 불가 | — | 설정 키 |
| `enabled` | `boolean` | 불가 | `false` | 판독 허용 |
| `attempts` | `integer` | 불가 | `0` | 판독 시도 누계 |
| `approved` | `integer` | 불가 | `0` | 자동 승인 누계 |
| `last_seen` | `timestamp with time zone` | 허용 | — | 마지막 작업자 응답 시각 |
| `stop_at` | `timestamp with time zone` | 불가 | `(now() + '80 days'::interval)` | 판독 중지 예정 시각 |

- `scan_state_id_check` · `CHECK ((id = 1))`
- `scan_state_pkey` · `PRIMARY KEY (id)`

[목차로 돌아가기](#fare-스키마-명세서)

### scan_work

증빙별 작업 배정 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `obj` | `uuid` | 불가 | — | 대상 증빙 |
| `lease` | `uuid` | 허용 | — | 한시 작업 배정 키 |
| `expires` | `timestamp with time zone` | 허용 | — | 배정 만료 시각 |
| `tries` | `integer` | 불가 | — | 누적 시도 횟수 |
| `issue` | `text` | 허용 | — | 판독 문제 구분 |

- `scan_work_obj_fkey` · `FOREIGN KEY (obj) REFERENCES evidence(obj) ON DELETE CASCADE`
- `scan_work_pkey` · `PRIMARY KEY (obj)`
- `scan_work_lease_key` · `UNIQUE (lease)`

[목차로 돌아가기](#fare-스키마-명세서)

### vision_consent

증빙별 외부 판독 동의 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `obj` | `uuid` | 불가 | — | 대상 증빙 |
| `version` | `text` | 불가 | — | 동의 버전 |
| `accepted_at` | `timestamp with time zone` | 불가 | `now()` | 동의 시각 |
| `ticket` | `uuid` | 허용 | — | 판독 요청과 연결한 배정 키 |

- `vision_consent_version_check` · `CHECK ((version = 'vision-v1'::text))`
- `vision_consent_obj_fkey` · `FOREIGN KEY (obj) REFERENCES evidence(obj) ON DELETE CASCADE`
- `vision_consent_pkey` · `PRIMARY KEY (obj)`

[목차로 돌아가기](#fare-스키마-명세서)

### vision_control

외부 판독 연결 상태 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 불가 | — | 설정 키 |
| `enabled` | `boolean` | 불가 | `true` | 외부 판독 허용 |
| `probe` | `text` | 불가 | `'pending'::text` | 연결 점검 상태 |
| `token` | `uuid` | 허용 | — | 점검 응답 대조 키 |
| `started` | `timestamp with time zone` | 허용 | — | 점검 시작 시각 |

- `vision_control_id_check` · `CHECK ((id = 1))`
- `vision_control_pkey` · `PRIMARY KEY (id)`

[목차로 돌아가기](#fare-스키마-명세서)

### vision_counts

시간대별 외부 판독 사용량 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `zone` | `text` | 불가 | — | 집계 시간대 |
| `period` | `date` | 불가 | — | 사용량 집계 기준일 |
| `units` | `integer` | 불가 | — | 판독 사용 단위 누계 |

- `vision_counts_units_check` · `CHECK (((units >= 0) AND (units <= 900)))`
- `vision_counts_pkey` · `PRIMARY KEY (zone, period)`

[목차로 돌아가기](#fare-스키마-명세서)

## 이동과 게시물

### carpools

카풀 모집과 동승 안내 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 불가 | `nextval('carpools_id_seq'::regclass)` | 게시물 번호 |
| `owner` | `text` | 불가 | — | 작성 회원 |
| `kind` | `text` | 불가 | — | 모집 구분 |
| `origin` | `text` | 불가 | — | 출발지 |
| `destination` | `text` | 불가 | — | 목적지 |
| `departure` | `timestamp with time zone` | 불가 | — | 출발 시각 |
| `seats` | `integer` | 불가 | — | 인원 |
| `note` | `text` | 불가 | — | 상세 안내 |
| `chat` | `text` | 불가 | — | 연락용 대화방 |
| `closed` | `boolean` | 불가 | `false` | 모집 마감 여부 |
| `public_note` | `boolean` | 불가 | `true` | 안내 문구 공개 여부 |

- `carpools_chat_check` · `CHECK ((chat ~ '^https://open[.]kakao[.]com/o/[a-zA-Z0-9_-]{1,80}$'::text))`
- `carpools_destination_check` · `CHECK (((length(destination) >= 1) AND (length(destination) <= 40)))`
- `carpools_kind_check` · `CHECK ((kind = ANY (ARRAY['driver'::text, 'rider'::text])))`
- `carpools_note_check` · `CHECK ((length(note) <= 120))`
- `carpools_origin_check` · `CHECK (((length(origin) >= 1) AND (length(origin) <= 40)))`
- `carpools_seats_check` · `CHECK (((seats >= 1) AND (seats <= 8)))`
- `carpools_owner_fkey` · `FOREIGN KEY (owner) REFERENCES profiles(uid) ON DELETE CASCADE`
- `carpools_pkey` · `PRIMARY KEY (id)`
- `carpools_owner_departure_key` · `UNIQUE (owner, departure)`
- `carpool_departure` · `CREATE INDEX carpool_departure ON fare.carpools USING btree (departure)`

[목차로 돌아가기](#fare-스키마-명세서)

### taxi_groups

공동 택시 영수증과 참여 코드 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `receipt` | `uuid` | 불가 | — | 공유 영수증 객체 키 |
| `digest` | `text` | 불가 | — | 영수증 지문 |
| `code` | `text` | 불가 | `upper("left"(replace((gen_random_uuid())::text, '-'::text, ''::text), 12))` | 동승 참여 코드 |
| `direction` | `text` | 불가 | — | 이동 방향 |
| `trip` | `jsonb` | 불가 | — | 공통 이동 내역 |
| `seats` | `integer` | 불가 | — | 총 탑승 인원 |
| `total` | `integer` | 불가 | — | 총 결제액(원) |
| `closed` | `boolean` | 불가 | `false` | 추가 참여 마감 여부 |

- `taxi_groups_check` · `CHECK ((total >= seats))`
- `taxi_groups_seats_check` · `CHECK (((seats >= 2) AND (seats <= 99)))`
- `taxi_groups_pkey` · `PRIMARY KEY (receipt)`
- `taxi_groups_code_key` · `UNIQUE (code)`
- `taxi_groups_digest_key` · `UNIQUE (digest)`

[목차로 돌아가기](#fare-스키마-명세서)

### taxi_shares

공동 택시비의 신청별 배분 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `req` | `integer` | 불가 | — | 동승자 개인 신청 |
| `receipt` | `uuid` | 불가 | — | 공유 영수증 |
| `seat` | `integer` | 불가 | — | 해당 그룹 내 순번 |
| `proof_live` | `boolean` | 불가 | `true` | 공동 증빙 사용 여부 |
| `accepted_at` | `timestamp with time zone` | 불가 | — | 공동 사용 동의 시각 |
| `consent` | `text` | 불가 | — | 동의 문안 버전 |

- `taxi_shares_consent_check` · `CHECK ((consent = 'taxi-v1'::text))`
- `taxi_shares_seat_check` · `CHECK ((seat > 0))`
- `taxi_shares_receipt_fkey` · `FOREIGN KEY (receipt) REFERENCES taxi_groups(receipt) ON DELETE CASCADE`
- `taxi_shares_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id) ON DELETE CASCADE`
- `taxi_shares_pkey` · `PRIMARY KEY (req)`
- `taxi_shares_receipt_seat_key` · `UNIQUE (receipt, seat)`

[목차로 돌아가기](#fare-스키마-명세서)

### taxi_receipts

개별 택시 영수증 중복 확인 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `req` | `integer` | 불가 | — | 해당 신청 |
| `digest` | `text` | 불가 | — | 영수증 이미지 지문 |

- `taxi_receipts_req_fkey` · `FOREIGN KEY (req) REFERENCES fare_requests(id) ON DELETE CASCADE`
- `taxi_receipts_pkey` · `PRIMARY KEY (digest, req)`

[목차로 돌아가기](#fare-스키마-명세서)

### assembly_posts

학생들의 총회 이야기 게시물 · RLS 미사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 불가 | `gen_random_uuid()` | 게시물 및 사진 경로의 기준 키 |
| `author` | `text` | 불가 | — | 작성자 확인용 HMAC |
| `caption` | `text` | 불가 | — | 게시글 본문 |
| `photos` | `integer` | 불가 | — | 사진 수 |
| `consent` | `text` | 불가 | — | 게시 동의 버전 |
| `created` | `timestamp with time zone` | 불가 | `now()` | 생성 시각 |
| `state` | `text` | 불가 | `'draft'::text` | 초안·공개·삭제 대기 상태 |

- `assembly_posts_caption_check` · `CHECK ((length(caption) <= 160))`
- `assembly_posts_consent_check` · `CHECK ((consent = 'public-story-v1'::text))`
- `assembly_posts_photos_check` · `CHECK (((photos >= 1) AND (photos <= 4)))`
- `assembly_posts_state_check` · `CHECK ((state = ANY (ARRAY['draft'::text, 'live'::text, 'removed'::text])))`
- `assembly_posts_pkey` · `PRIMARY KEY (id)`

[목차로 돌아가기](#fare-스키마-명세서)

## 운영과 통계

### audit_log

작업 중복 방지와 접근 감사 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `actor` | `text` | 불가 | — | 작업 주체 식별자 |
| `k` | `uuid` | 불가 | — | 작업별 재요청 대조 키 |
| `action` | `text` | 허용 | — | 수행한 작업 |
| `target` | `text` | 허용 | — | 대상 신청·예약·객체 등 참조값 |
| `created` | `timestamp with time zone` | 허용 | `now()` | 기록 시각 |

- `audit_log_pkey` · `PRIMARY KEY (actor, k)`
- `activity` · `CREATE INDEX activity ON fare.audit_log USING btree (actor, created)`

[목차로 돌아가기](#fare-스키마-명세서)

### final_report

정리 직전의 누적 통계와 인증 계정 정리 상태 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 불가 | — | 단일 집계 키 |
| `totals` | `jsonb` | 불가 | — | 확정된 집계 결과 |
| `frozen_at` | `timestamp with time zone` | 불가 | — | 집계 확정 시각 |
| `auth_users` | `integer` | 허용 | — | 인증 계정 정리 전 대상 수 |
| `auth_finished` | `timestamp with time zone` | 허용 | — | 인증 계정 정리 완료 기록 시각 |

- `final_report_auth_users_check` · `CHECK ((auth_users >= 0))`
- `final_report_id_check` · `CHECK ((id = 1))`
- `final_report_pkey` · `PRIMARY KEY (id)`

[목차로 돌아가기](#fare-스키마-명세서)

### r2_daily

파일 저장소 일별 사용량 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `day` | `date` | 불가 | — | 집계일 |
| `writes` | `bigint` | 불가 | `0` | 쓰기 횟수 |
| `reads` | `bigint` | 불가 | `0` | 읽기 횟수 |

- `r2_daily_pkey` · `PRIMARY KEY (day)`

[목차로 돌아가기](#fare-스키마-명세서)

### r2_limits

저장소 사용량 한도와 승인 상태 · RLS 사용 · 직접 권한 없음

| 열 | 자료형 | NULL | 기본값 | 의미 |
| --- | --- | --- | --- | --- |
| `metric` | `text` | 불가 | — | 사용량 항목 |
| `allowance` | `bigint` | 불가 | — | 산정 기준 허용량 |
| `reserved` | `bigint` | 불가 | `0` | 미리 확보한 사용량 |
| `ceiling` | `integer` | 불가 | `80` | 허용 한도 비율(%) |
| `lock_id` | `uuid` | 허용 | — | 제한 해제 대조 키 |
| `locked_at` | `timestamp with time zone` | 허용 | — | 제한 시작 시각 |
| `attempted` | `bigint` | 불가 | `0` | 제한 발생 시 시도량 |
| `approved_floor` | `bigint` | 불가 | `0` | 승인 유지 기준 사용량 |
| `pending` | `bigint` | 불가 | `0` | 승인 대기 사용량 |
| `approved_at` | `timestamp with time zone` | 허용 | — | 승인 시각 |

- `r2_limits_allowance_check` · `CHECK ((allowance > 0))`
- `r2_limits_ceiling_check` · `CHECK ((ceiling = ANY (ARRAY[80, 85, 90, 95])))`
- `r2_limits_metric_check` · `CHECK ((metric = ANY (ARRAY['bytes'::text, 'writes'::text, 'reads'::text])))`
- `r2_limits_reserved_check` · `CHECK ((reserved >= 0))`
- `r2_limits_pkey` · `PRIMARY KEY (metric)`

[목차로 돌아가기](#fare-스키마-명세서)
