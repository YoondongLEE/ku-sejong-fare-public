<!-- 해당 예약에서 실제로 송금할 금액을 강조한다. -->
<script setup lang="ts">
defineProps<{ amount: number }>();
</script>

<template>
  <div class="transfer-amount">
    <span>송금할 총액</span>
    <strong>{{ amount.toLocaleString("ko-KR") }}원</strong>
  </div>
</template>

<style scoped>
.transfer-amount {
  container-type: inline-size;
  text-align: center;
  padding: 14px 10px;
  border-radius: 6px;
  color: var(--ku);
  background: color-mix(in srgb, var(--ku) 6%, var(--paper));
  font-size: 15px;
  font-weight: 650;
}
.transfer-amount strong {
  display: block;
  font-size: 32px;
  font-size: min(36px, 12cqi);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  margin-top: 4px;
  white-space: nowrap;
}
</style>
