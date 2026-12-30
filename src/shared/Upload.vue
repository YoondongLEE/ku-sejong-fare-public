<!-- 파일을 업로드 규격으로 변환하고 부모에게 완성된 이미지만 전달한다. -->
<script setup lang="ts">
import { ref } from "vue";
import { ImagePlus } from "lucide-vue-next";
import { demo } from "../api";
import { encodeUpload, imageFormats, maxImageMB } from "./encodeUpload";
const props = defineProps<{
  certificate?: boolean;
  sample?: boolean;
  preview?: boolean;
}>();
const processing = ref(false);
const cropped = ref(false);
let selection = 0;
const data = defineModel<string>({ required: true });
const err = ref("");

// 선택한 파일의 변환 결과를 미리보기와 입력값에 반영한다.
async function load(e: Event) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0];
  if (!file) return;
  const current = ++selection;
  processing.value = true;
  input.value = "";
  data.value = "";
  cropped.value = false;
  err.value = "";
  try {
    const image = await encodeUpload(file, props.certificate);
    if (current !== selection) return;
    data.value = image.url;
    cropped.value = image.cropped;
  } catch (error) {
    if (current !== selection) return;
    const reason = error instanceof Error ? error.message : "";
    if (reason === "small")
      err.value = "사진이 너무 작습니다. 글자가 선명한 원본을 선택해 주세요.";
    else if (reason === "sourceSize")
      err.value = `사진 한 장당 최대 ${maxImageMB}MB까지 선택할 수 있습니다.`;
    else if (reason === "large")
      err.value =
        "자동 압축 후에도 사진이 큽니다. 불필요한 여백을 잘라 다시 선택해 주세요.";
    else if (reason === "heif")
      err.value =
        "HEIC·HEIF 사진을 변환하지 못했습니다. JPG로 저장하거나 사진을 화면에 띄워 캡처한 뒤 올려 주세요.";
    else
      err.value = `사진을 읽을 수 없습니다. ${imageFormats} 파일을 선택해 주세요.`;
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
      accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
      class="sr-only"
      @change="load" /></label
  ><small v-if="processing" role="status"
    >사진을 자동으로 압축하고 있습니다.</small
  ><img
    v-if="data"
    :src="data"
    class="max-h-72 mx-auto"
    alt="제출 사진 미리보기"
  />
  <small v-if="data && cropped" role="status">
    긴 화면은 위쪽만 첨부됩니다. 이름·학번·학적 상태·학과가 모두 보이는지
    미리보기에서 확인해 주세요. 잘렸다면 기본정보 부분만 캡처해 다시 선택해
    주세요.
  </small>
  <small v-if="demo && sample && !data" role="status"
    >가상 증빙 한 장이 준비됐습니다.</small
  >
  <small v-else-if="demo && !preview && !data"
    >데모에서는 비워 두면 가상 증빙을 사용합니다.</small
  ><small v-if="err" role="alert">{{ err }}</small>
</template>
