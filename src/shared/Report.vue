<!-- 운영 통계를 화면과 엑셀에서 동일한 집계 기준으로 제공한다. -->
<script setup lang="ts">
import type { AdminData } from "../admin/types";
import { demo } from "../api";
import { computed } from "vue";
import { koreanTime } from "../home/deadlines";
import { columns, missingStat, reportFile } from "./report";
const props = defineProps<{ m: AdminData }>();
const data = computed<Record<string, number | null>>(() => ({
  ...props.m.stats,
  authUsers: props.m.authUsers,
}));

// 통계 확정 여부에 따라 파일명을 구별하고 내려받기 주소를 해제한다.
function download() {
  const file = reportFile(data.value, !!props.m.frozenAt);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(file)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  link.download =
    "참석비용지원_" + (props.m.frozenAt ? "최종통계" : "중간집계") + ".xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
</script>
<template>
  <section>
    <div class="between">
      <h2>운영 통계</h2>
      <strong>{{ m.frozenAt ? "최종" : "중간 집계" }}</strong>
    </div>
    <p>
      신청·지원·후원 인원은 계정별로 한 번만 계산합니다. 지원금과 후원 인원은
      후원자의 송금 완료 표시 기준입니다. 미입금 신고 확인 중인 건은 제외합니다.
    </p>
    <dl>
      <div v-for="[key, label, unit] in columns" :key="key" class="between">
        <dt>{{ label }}</dt>
        <dd>
          {{
            data[key] == null
              ? missingStat(key, !!m.frozenAt)
              : data[key].toLocaleString("ko-KR") + unit
          }}
        </dd>
      </div>
    </dl>
    <div v-if="demo" class="pair">
      <RouterLink class="btn" to="/demo-verify?role=student"
        >재학생 인증 체험</RouterLink
      >
      <RouterLink class="btn" to="/demo-verify?role=alumni"
        >졸업생 가입 체험</RouterLink
      >
    </div>
    <p v-if="!m.frozenAt">
      <template v-if="m.authUsers == null">
        Firebase 계정 수를 불러오지 못했습니다. 잠시 후 새로고침해 주시기
        바랍니다.
      </template>
      <template v-else>
        관리자 계정은 제외합니다. 화면을 새로고침하면 계정 수가 갱신됩니다.
      </template>
      <br />통계 확정 예정일 · {{ koreanTime(m.deadline, 30) }} (후원 마감 30일
      후)
    </p>
    <p v-else>
      통계 확정 · {{ koreanTime(m.frozenAt) }}<br />Firebase 계정 정리 ·
      {{
        m.authFinished
          ? koreanTime(m.authFinished) + " 완료"
          : "미완료 · 예약 작업과 권한 확인"
      }}
    </p>
    <p v-if="m.cleanerConfigured === false && !m.authFinished" class="note">
      Firebase 계정 자동 삭제 권한이 설정되지 않았습니다. 계정 정리일 전에 운영
      설정을 확인하시기 바랍니다.
    </p>
    <button @click="download">엑셀 다운로드</button>
  </section>
</template>
<style scoped>
dl > div {
  padding: 9px 0;
  border-bottom: 1px solid var(--line);
}
dd {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
