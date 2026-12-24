<script setup lang="ts">
import { ref } from "vue";
import { ImagePlus } from "lucide-vue-next";
import { demo } from "./api";
import { encodeUpload } from "./encodeUpload";
const props = defineProps<{ certificate?: boolean }>();
const dimensions = ref("");
const processing = ref(false);
let selection = 0;
const data = defineModel<string>({ required: true });
const err = ref("");
async function load(e: Event) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0];
  if (!file) return;
  const current = ++selection;
  processing.value = true;
  input.value = "";
  data.value = "";
  dimensions.value = "";
  err.value = "";
  try {
    const image = await encodeUpload(file, props.certificate);
    if (current !== selection) return;
    dimensions.value = `제출 이미지 · ${image.width} × ${image.height}px · ${Math.ceil(image.size / 1000)}KB`;
    data.value = image.url;
  } catch (error) {
    if (current !== selection) return;
    err.value =
      error instanceof Error && error.message === "small"
        ? "사진이 너무 작습니다. 글자가 선명하게 보이는 원본을 선택해 주시기 바랍니다."
        : "12MB 이내의 JPG, PNG, WebP 사진을 선택해 주시기 바랍니다. 용량이 크면 문서 바깥 여백을 잘라 다시 시도하실 수 있습니다.";
  } finally {
    if (current === selection) processing.value = false;
  }
}
</script>
<template>
  <label class="upload"
    ><ImagePlus />{{ data ? "사진 바꾸기" : "사진 선택"
    }}<input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      class="sr-only"
      @change="load" /></label
  ><small v-if="processing" role="status">사진을 준비하고 있습니다.</small
  ><img
    v-if="data"
    :src="data"
    class="max-h-72 mx-auto"
    alt="제출 사진 미리보기"
  /><small v-if="certificate && data && dimensions">{{ dimensions }}</small
  ><small v-if="demo && !data"
    >데모에서는 비워 두면 가상 증빙을 사용합니다.</small
  ><small v-if="err">{{ err }}</small>
</template>
