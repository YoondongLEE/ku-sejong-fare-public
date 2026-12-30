<!-- 검토 중인 신고의 신청서와 연락처를 표시하며 계좌 열람은 별도 흐름으로 분리한다. -->
<script setup lang="ts">
import type { ReviewItem } from "./types";
import TaxiProgress from "../requests/TaxiProgress.vue";
import { isExpenseKind, methodLabel, receiptDate } from "../requests/travel";
import DisputeAccount from "../funding/DisputeAccount.vue";
import { koreanTime } from "../home/deadlines";

defineProps<{ q: ReviewItem }>();
const reporter: Record<string, string> = {
  student: "신청자",
  alumni: "후원자",
  admin: "운영자",
};
</script>
<template>
  <div v-if="q.applicant" class="dispute-info applicant-info">
    <b>지원 신청서 · 운영자 전용</b>
    <dl>
      <dt>신청 일시</dt>
      <dd>{{ koreanTime(q.applicant.submittedAt) }}</dd>
      <dt>신청자 이메일</dt>
      <dd>
        {{ q.applicant.email || "확인 불가 · 새로고침 후 다시 확인해 주세요." }}
      </dd>
      <dt>학과·전공</dt>
      <dd>
        {{ q.applicant.post?.department || "기록 없음" }}
        <span v-if="q.applicant.post?.cohort" class="keep">
          · {{ q.applicant.post.cohort }}학번</span
        >
      </dd>
      <dt>신청 메시지</dt>
      <dd class="application-message">
        {{ q.applicant.post?.message || "작성하지 않음" }}
      </dd>
      <dt>신청 시 동의</dt>
      <dd>
        {{
          [
            q.applicant.consents?.terms && "반환 조건",
            q.applicant.consents?.publication && "신청 정보 공개",
            q.applicant.consents?.account && "후원자 계좌 제공",
          ]
            .filter(Boolean)
            .join(" · ") || "기록 없음"
        }}
      </dd>
    </dl>
    <small>신청자 이메일은 신고 확인에만 사용해 주세요.</small>
  </div>
  <p v-if="q.details?.amount != null">
    {{ q.details.direction }} ·
    {{
      q.details.goal
        ? "총 " + q.details.goal.toLocaleString("ko-KR") + "원 중 "
        : ""
    }}{{ q.details.amount.toLocaleString("ko-KR") }}원
  </p>
  <TaxiProgress v-if="q.details?.taxiSplit" :split="q.details.taxiSplit" />
  <p v-for="(l, i) in q.details?.legs" :key="i" class="trip-line">
    <b v-if="q.applicant && !isExpenseKind(l.method)"
      >교통편 {{ Number(i) + 1 }} ·
    </b>
    {{ methodLabel(l) }} ·
    <span v-if="l.paidAt" class="keep"
      >{{ receiptDate(l.method, l.paidAt) }} ·
    </span>
    {{ l.route }} · {{ l.won.toLocaleString("ko-KR") }}원
  </p>
  <div
    v-if="
      q.kind === 'request' &&
      q.details.status === 'DISPUTED' &&
      q.details.dispute
    "
    class="dispute-info"
  >
    <b>후원자 정보 · 운영자 전용</b>
    <dl>
      <dt>후원자</dt>
      <dd v-if="q.details.dispute.identity">
        {{ q.details.dispute.identity.department }}
        {{ q.details.dispute.identity.cohort }}학번
        {{ q.details.dispute.identity.name || "이름 비공개" }}
      </dd>
      <dd v-else>{{ q.details.dispute.saved ? "익명" : "정보 미등록" }}</dd>
      <dt>가입 이메일</dt>
      <dd>
        {{
          q.details.dispute.email ||
          "확인 불가 · 새로고침 후 다시 확인해 주세요."
        }}
      </dd>
      <dt>예약 번호</dt>
      <dd>#{{ q.details.rid?.slice(0, 6) ?? "확인 불가" }}</dd>
      <dt>송금 완료 표시</dt>
      <dd>
        {{
          q.details.dispute.sentAt
            ? koreanTime(q.details.dispute.sentAt)
            : "표시 없음"
        }}
      </dd>
      <dt>신고 접수</dt>
      <dd>
        {{ koreanTime(q.details.dispute.reportedAt) }} ·
        {{ reporter[q.details.dispute.reportedBy] || "신고자 확인 불가" }}
      </dd>
    </dl>
    <DisputeAccount
      v-if="q.details.rid && q.details.dispute.accountAvailable"
      :id="q.id"
      :rid="q.details.rid"
      :key="q.details.rid"
    />
    <small v-else>현재 열람 가능한 신고용 계좌가 없습니다.</small>
    <small
      >가입 이메일은 신고 확인에만 사용해 주세요. 실제 입금 여부는 양측에 확인해
      주세요.</small
    >
  </div>
</template>
<style scoped src="../styles/ReportDetails.css"></style>
