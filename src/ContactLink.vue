<script setup lang="ts">
import { ArrowUpRight } from "lucide-vue-next";
defineProps<{ contact?: string }>();
</script>

<template>
  <a
    class="contact-link"
    :href="
      /^https:\/\/open\.kakao\.com\/o\/[a-zA-Z0-9_-]+$/.test(contact || '')
        ? contact
        : 'https://open.kakao.com/o/seztCR2i'
    "
    target="_blank"
    rel="noopener noreferrer"
    title="카카오톡 오픈채팅으로 문의하기 (새 창)"
    ><slot>카카오톡 문의</slot><ArrowUpRight :size="15" aria-hidden="true"
  /></a>
</template>
