<script setup lang="ts">
import { ref, onUnmounted } from "vue";
import { api } from "./api";
const props = defineProps<{ id: number; count: number }>();
const image = ref(""),
  error = ref(""),
  slot = ref(-1);
let version = 0,
  timer: ReturnType<typeof setTimeout>;
function close() {
  version++;
  clearTimeout(timer);
  slot.value = -1;
  image.value = error.value = "";
  document.removeEventListener("visibilitychange", close);
}
async function show(index: number) {
  const opened = slot.value === index;
  close();
  if (opened) return;
  const seq = version;
  document.addEventListener("visibilitychange", close);
  slot.value = index;
  try {
    const result = await api("proof", { id: props.id, slot: index });
    if (seq !== version) return;
    image.value = result.demo ? "demo" : result.image;
    timer = setTimeout(close, 60000);
  } catch (e) {
    if (seq === version)
      error.value =
        e instanceof Error ? e.message : "열 수 없습니다. 새로고침해 주세요.";
  }
}
onUnmounted(close);
const title = (index: number) =>
  index === 0 ? "현장 사진" : "영수증 " + index;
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
