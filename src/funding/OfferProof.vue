<!-- 후원자가 증빙을 요청할 때만 열고 닫을 때 미리보기를 해제한다. -->
<script setup lang="ts">
import { useSensitivePreview } from "../shared/useSensitivePreview";
import { ref } from "vue";
import { api } from "../api";
const props = defineProps<{
  id: number;
  count: number;
  legs: { method: string }[];
}>();
const image = ref(""),
  error = ref(""),
  slot = ref(-1);
let version = 0,
  timer: ReturnType<typeof setTimeout>;

// 진행 중인 조회와 화면에 남은 값을 정리한다.
function close() {
  version++;
  clearTimeout(timer);
  slot.value = -1;
  image.value = error.value = "";
}

// 요청한 증빙만 미리보기로 연다.
async function show(index: number) {
  const opened = slot.value === index;
  close();
  if (opened) return;
  const seq = version;

  slot.value = index;
  try {
    const result = await api("proof", { id: props.id, slot: index });
    if (seq !== version || document.hidden) return;
    image.value = result.demo ? "demo" : result.image;
    timer = setTimeout(close, 60000);
  } catch (e) {
    if (seq === version)
      error.value =
        e instanceof Error ? e.message : "열 수 없습니다. 새로고침해 주세요.";
  }
}
useSensitivePreview(close);
const title = (index: number) =>
  index === 0
    ? "현장 사진"
    : (props.legs[index - 1]?.method === "자차"
        ? "내비게이션 주행 이력 "
        : "영수증 ") + index;
</script>
<template>
  <div class="proof">
    <div class="buttons">
      <button
        v-for="n in count"
        :key="n"
        @click="show(n - 1)"
        :aria-expanded="slot === n - 1"
      >
        {{ title(n - 1) }} {{ slot === n - 1 ? "닫기" : "보기" }}
      </button>
    </div>
    <div v-if="slot >= 0" aria-live="polite">
      <p v-if="error">{{ error }}</p>
      <p v-else-if="image === 'demo'" class="note">
        시연용 {{ title(slot) }}입니다. 실제 사진은 표시하지 않습니다.
      </p>
      <img v-else-if="image" :src="image" :alt="title(slot)" />
      <p v-else>불러오는 중…</p>
    </div>
  </div>
</template>
<style scoped>
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
button {
  font-size: 14px;
  padding: 8px 12px;
}
img {
  display: block;
  max-width: 100%;
  margin: 12px auto;
}
</style>
