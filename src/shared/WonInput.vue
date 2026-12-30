<!-- 표시할 금액에는 자릿수 구분을 적용하고 입력 모델에는 숫자를 전달한다. -->
<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";

const props = defineProps<{ max: number }>();
const amount = defineModel<number | null>({ required: true });
const input = ref<HTMLInputElement>();
const format = (n: number | null) => n?.toLocaleString("ko-KR") ?? "";
const invalid = ref("");
const text = computed(() =>
  amount.value == null ? invalid.value : format(amount.value),
);
watchEffect(() => {
  const n = amount.value;
  input.value?.setCustomValidity(
    !text.value || (n !== null && n >= 1 && n <= props.max)
      ? ""
      : `1원부터 ${format(props.max)}원까지 정수로 입력해 주세요.`,
  );
});

// 금액을 다시 표시한 뒤에도 입력하던 위치를 유지한다.
function edit(event: Event) {
  const field = event.target as HTMLInputElement;
  const raw = field.value;
  const caret = field.selectionStart ?? raw.length;
  const digits = raw.replaceAll(",", "");
  const value = Number(digits);
  // Never reinterpret a negative, decimal or malformed pasted amount.
  if (
    !/^\d+$/.test(digits) ||
    !Number.isSafeInteger(value) ||
    ((event as InputEvent).inputType === "insertFromPaste" &&
      raw.includes(",") &&
      raw !== format(value))
  ) {
    invalid.value = raw;
    amount.value = null;
    return;
  }
  // Keep the same digits to the right of the caret as separators move.
  const right = raw.slice(caret).replaceAll(",", "").length;
  const formatted = format(value);
  let pos = formatted.length;
  for (let i = 0; i < right && pos;) {
    if (formatted[--pos] !== ",") i++;
  }
  if (
    formatted[pos - 1] === "," &&
    raw[caret - 1] !== "," &&
    (event as InputEvent).inputType !== "deleteContentForward"
  )
    pos--;
  invalid.value = "";
  field.value = formatted;
  field.setSelectionRange(pos, pos);
  amount.value = value;
}
</script>

<template>
  <input
    ref="input"
    type="text"
    inputmode="numeric"
    required
    :value="text"
    @input="edit"
  />
</template>
