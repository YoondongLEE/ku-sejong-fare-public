<script setup lang="ts">
import { ref } from "vue";
import { ImagePlus } from "lucide-vue-next";
import { demo } from "./api";
const data = defineModel<string>({ required: true });
const err = ref("");
async function load(e: Event) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0];
  if (!file) return;
  data.value = "";
  err.value = "";
  try {
    if (
      file.size > 12000000 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )
      throw Error();
    const img = await createImageBitmap(file);
    const c = document.createElement("canvas"),
      k = Math.min(1, 1500 / Math.max(img.width, img.height));
    c.width = img.width * k;
    c.height = img.height * k;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const url = c.toDataURL("image/jpeg", 0.8);
    if (url.length > 920000) throw Error();
    data.value = url;
  } catch {
    err.value = "사진 크기를 줄여 JPG, PNG, WebP로 다시 선택하시기 바랍니다.";
  } finally {
    input.value = "";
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
  ><img
    v-if="data"
    :src="data"
    class="max-h-72 mx-auto"
    alt="제출 사진 미리보기"
  /><small v-if="demo && !data"
    >데모에서는 비워 두면 가상 증빙을 사용합니다.</small
  ><small v-if="err">{{ err }}</small>
</template>
