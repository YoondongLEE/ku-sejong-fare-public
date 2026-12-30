<!-- 홈 미리보기와 전체 앨범의 목록, 사진 탐색, 게시물 작성을 담당한다. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Images,
  Trash2,
  X,
} from "lucide-vue-next";
import { actor, demo } from "../api";
import { encodeUpload, imageFormats, maxImageMB } from "../shared/encodeUpload";
import type { Story } from "./demoStories";
import type { Entry } from "../home/HomeEntries.vue";
import Guestbook, { type Signature } from "./Guestbook.vue";
import { useStorySource } from "./useStorySource";
const { samples, stories } = useStorySource();
const props = defineProps<{
  preview?: boolean;
  completed?: Entry[];
  member: {
    role?: string;
    ended?: boolean;
    verification?: string;
    publicLists?: { guestbook?: Signature[] };
  };
}>();
defineEmits(["try-student"]);
const student = computed(
  () =>
    props.member.role === "student" && props.member.verification === "APPROVED",
);
const mine = ref(false);
const posts = ref<Story[]>([]);
const all = computed(() =>
  mine.value
    ? posts.value.filter((s) => s.owner === actor.value)
    : [...posts.value, ...samples.value],
);
const mobile = window.matchMedia("(max-width: 650px)");
const batch = ref(mobile.matches ? 3 : 6);
const limit = ref(batch.value);
const visible = computed(() =>
  all.value.slice(0, props.preview ? 3 : limit.value),
);
const album = ref<HTMLElement>();

// 현재 화면 너비에 맞춰 한 번에 보여 줄 사진 수를 조정한다.
function resizeAlbum() {
  batch.value = mobile.matches ? 3 : 6;
  // Preserve expanded stories when rotating the screen.
  limit.value = Math.max(visible.value.length, batch.value);
}
watch(mine, () => (limit.value = batch.value));

// 이미 표시한 게시물을 유지한 채 다음 묶음을 추가한다.
async function showMore() {
  const firstNew = visible.value.length;
  limit.value += batch.value;
  await nextTick();
  album.value
    ?.querySelectorAll<HTMLButtonElement>(".print")
    [firstNew]?.focus({ preventScroll: true });
}
const editor = ref<HTMLDialogElement>();
const viewer = ref<HTMLDialogElement>();
const selectedId = ref("");
const selected = computed(() =>
  all.value.find((s) => s.id === selectedId.value),
);
const index = ref(0);
const caption = ref("");
const photos = ref<string[]>([]);
const agreed = ref(false);
const busy = ref(false);
const warning = ref("");
const feedback = ref("");
const maxPhotos = 4;
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("ku-story-demo")
    : null;

// 현재 회원 기준으로 사진 목록과 본인 글 여부를 갱신한다.
async function refresh() {
  try {
    posts.value = await stories("list");
  } catch {
    feedback.value = "사진을 불러올 수 없습니다.";
  }
}
onMounted(async () => {
  if (!props.preview) mobile.addEventListener("change", resizeAlbum);
  if (channel) channel.onmessage = refresh;
  window.addEventListener("focus", refresh);
  await refresh();
  if (!props.preview && location.hash === "#album") {
    await nextTick();
    if (location.hash === "#album") album.value?.scrollIntoView();
  }
});
onUnmounted(() => {
  mobile.removeEventListener("change", resizeAlbum);
  channel?.close();
  window.removeEventListener("focus", refresh);
});
watch(() => props.member, refresh);
watch(selected, (story) => {
  if (!story) viewer.value?.close();
});

// 선택한 게시물의 사진을 확대해 연다.
function view(s: Story) {
  index.value = 0;
  selectedId.value = s.id;
  viewer.value?.showModal();
}

// 현재 게시물 안에서 사진 표시 순서를 바꾼다.
function move(delta: number) {
  if (!selected.value) return;
  const count = selected.value.photos.length;
  index.value = (index.value + count + delta) % count;
}
let startX = 0,
  startY = 0;

// 사진 넘김을 판별할 첫 터치 좌표를 기록한다.
function startSwipe(event: TouchEvent) {
  startX = event.touches[0].clientX;
  startY = event.touches[0].clientY;
}

// 손가락을 가로로 움직인 방향에 따라 사진을 넘긴다.
function swipe(event: TouchEvent) {
  const dx = event.changedTouches[0].clientX - startX;
  if (
    Math.abs(dx) > 45 &&
    Math.abs(dx) > Math.abs(event.changedTouches[0].clientY - startY)
  )
    move(dx > 0 ? -1 : 1);
}

// 작성 중인 사진과 글을 비워 다음 게시물에 남지 않게 한다.
function reset() {
  photos.value = [];
  caption.value = "";
  agreed.value = false;
  warning.value = "";
}

// 파일 선택 결과를 업로드 가능한 이미지로 변환한다.
async function pick(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (busy.value || !files.length) return;
  if (files.length + photos.value.length > maxPhotos) {
    warning.value = "사진은 한 글에 4장까지 올릴 수 있습니다.";
    return;
  }
  busy.value = true;
  warning.value = "";
  agreed.value = false;
  try {
    const added = [];
    for (const file of files) added.push((await encodeUpload(file)).url);
    photos.value.push(...added);
  } catch {
    warning.value =
      "선택한 사진을 추가하지 못했습니다. 파일 형식과 용량을 확인해 주세요.";
  } finally {
    busy.value = false;
  }
}

// 사진과 게시 동의를 확인한 뒤 앨범에 결과를 반영한다.
async function publish() {
  if (
    props.member.ended ||
    !student.value ||
    busy.value ||
    !photos.value.length ||
    !agreed.value
  )
    return;
  busy.value = true;
  try {
    posts.value = await stories("add", {
      id: crypto.randomUUID(),
      owner: actor.value,
      caption: caption.value.trim(),
      photos: [...photos.value],
      created: Date.now(),
    });
    editor.value?.close();
    channel?.postMessage("changed");
    feedback.value = demo
      ? "이야기를 올렸습니다. 이 브라우저에서만 볼 수 있습니다."
      : "이야기를 올렸습니다.";
  } catch {
    warning.value =
      "게시를 확인하지 못했습니다. 내 글을 확인한 뒤 다시 시도해 주세요.";
  } finally {
    busy.value = false;
  }
}

// 삭제할 게시물을 확인한 뒤 목록을 갱신한다.
async function remove(s: Story) {
  if (
    !s.owner ||
    (s.owner !== actor.value && props.member.role !== "admin") ||
    busy.value ||
    !confirm("사진과 글을 함께 삭제할까요?")
  )
    return;
  busy.value = true;
  try {
    posts.value = await stories("remove", s);
    channel?.postMessage("changed");
    feedback.value = "이야기를 삭제했습니다.";
  } catch {
    feedback.value = "삭제하지 못했습니다. 다시 시도해 주세요.";
    viewer.value?.close();
  } finally {
    busy.value = false;
  }
}

// 예시 글을 구분하고 실제 글에는 공개 범위에 맞는 작성자 표시와 게시일을 붙인다.
function stamp(s: Story) {
  if (!s.owner) return "예시";
  const date = new Date(s.created);
  return (
    (s.owner === actor.value ? "내 글" : "익명") +
    " · " +
    (date.getMonth() + 1) +
    "월 " +
    date.getDate() +
    "일"
  );
}
</script>

<template>
  <template v-if="!preview && completed?.length">
    <RouterLink class="album-link" to="/stories#album">
      학생들의 총회 이야기 <ArrowDown :size="15" aria-hidden="true" />
    </RouterLink>
    <Guestbook
      class="opening-book"
      :completed="completed"
      :groups="member.publicLists?.guestbook"
    />
  </template>
  <div
    ref="album"
    :id="preview ? undefined : 'album'"
    class="album"
    role="region"
    aria-label="학생들의 총회 이야기"
    :class="{ preview }"
  >
    <h2 class="album-title">학생들의 총회 이야기</h2>
    <div class="toolbar">
      <div v-if="!preview && student" class="filters">
        <button :aria-pressed="!mine" @click="mine = false">
          전체 <span>{{ posts.length + samples.length }}</span>
        </button>
        <button :aria-pressed="mine" @click="mine = true">내 글</button>
      </div>
      <span v-else class="total">전체 {{ all.length }}</span>
      <RouterLink v-if="preview" class="view-all" to="/stories#album">
        전체 보기 <ArrowRight :size="17" aria-hidden="true" />
      </RouterLink>
      <button
        v-else-if="!member.ended && student"
        class="primary"
        @click="editor?.showModal()"
      >
        <ImagePlus :size="18" />사진 올리기
      </button>
      <button
        v-else-if="!member.ended && demo && actor === 'guest'"
        class="primary"
        @click="$emit('try-student')"
      >
        <ImagePlus :size="18" />학생 A로 체험하기
      </button>
      <RouterLink
        v-else-if="!member.ended && actor === 'guest'"
        class="btn primary"
        to="/login"
      >
        <ImagePlus :size="18" aria-hidden="true" />로그인하고 사진 올리기
      </RouterLink>
    </div>
    <p v-if="feedback" role="status" class="feedback">{{ feedback }}</p>
    <div class="photos">
      <button class="print" v-for="s in visible" :key="s.id" @click="view(s)">
        <span class="shot">
          <img :src="s.photos[0]" alt="" loading="lazy" />
          <span v-if="s.photos.length > 1" class="counter"
            ><Images :size="14" />{{ s.photos.length }}장</span
          >
        </span>
        <span class="caption">{{ s.caption || "총회의 한 장면" }}</span>
        <small>{{ stamp(s) }}</small>
      </button>
    </div>
    <p v-if="!visible.length" class="empty">
      {{
        member.ended
          ? "등록된 사진이 없습니다."
          : "아직 올린 사진이 없어요. 첫 이야기를 남겨 보세요."
      }}
    </p>
    <button
      v-if="!preview && visible.length < all.length"
      class="more"
      @click="showMore"
    >
      이야기 더 보기 <span>{{ visible.length }} / {{ all.length }}</span>
      <ArrowDown :size="16" aria-hidden="true" />
    </button>
    <RouterLink
      v-if="!preview && completed?.length"
      class="album-link back-to-book"
      to="/stories#guestbook"
    >
      선배님들 방명록 <ArrowUp :size="15" aria-hidden="true" />
    </RouterLink>
    <!-- 확대 보기와 새 글 작성은 각자 선택 상태와 포커스를 관리한다. -->
    <dialog
      ref="viewer"
      aria-label="총회 사진 크게 보기"
      class="viewer"
      @close="selectedId = ''"
      @click.self="viewer?.close()"
      @keydown.left.prevent="move(-1)"
      @keydown.right.prevent="move(1)"
    >
      <template v-if="selected">
        <div class="bar">
          <span>{{ stamp(selected) }}</span>
          <button aria-label="사진 닫기" @click="viewer?.close()" autofocus>
            <X />
          </button>
        </div>
        <img
          :src="selected.photos[index]"
          :alt="selected.caption || '총회 현장 사진'"
          @touchstart.passive="startSwipe"
          @touchend.passive="swipe"
        />
        <div class="steps" v-if="selected.photos.length > 1">
          <button aria-label="이전 사진" @click="move(-1)">
            <ChevronLeft />
          </button>
          <span aria-live="polite"
            >{{ index + 1 }} / {{ selected.photos.length }}</span
          >
          <button aria-label="다음 사진" @click="move(1)">
            <ChevronRight />
          </button>
        </div>
        <p>{{ selected.caption }}</p>
        <button
          class="delete"
          v-if="
            selected.owner &&
            (selected.owner === actor || member.role === 'admin')
          "
          :disabled="busy"
          @click="remove(selected)"
        >
          <Trash2 :size="16" />글 삭제
        </button>
      </template>
    </dialog>
    <dialog
      ref="editor"
      class="editor"
      aria-label="총회 이야기 올리기"
      @close="reset"
      @cancel="busy && $event.preventDefault()"
    >
      <form @submit.prevent="publish">
        <div class="bar">
          <h2>총회 이야기 올리기</h2>
          <button
            type="button"
            aria-label="작성 닫기"
            :disabled="busy"
            @click="editor?.close()"
          >
            <X />
          </button>
        </div>
        <p v-if="!demo">
          누구나 사진과 글을 볼 수 있습니다. 후원 마감 뒤에도 게시글을 삭제할
          때까지 남습니다. 얼굴과 연락처, 학번은 가려 주세요.
        </p>
        <p v-else>
          데모에서는 예시 사진을 사용해 주세요. 사진과 글은 이 브라우저에만
          익명으로 표시됩니다.
        </p>
        <div class="thumbs" v-if="photos.length">
          <div v-for="(url, i) in photos" :key="i">
            <img :src="url" :alt="i + 1 + '번째 선택 사진'" />
            <button
              type="button"
              :aria-label="i + 1 + '번째 사진 빼기'"
              :disabled="busy"
              @click="
                photos.splice(i, 1);
                agreed = false;
              "
            >
              <X :size="17" />
            </button>
          </div>
        </div>
        <label v-if="photos.length < maxPhotos" class="upload">
          <input
            type="file"
            class="sr-only"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            :disabled="busy"
            @change="pick"
          />
          <ImagePlus :size="19" />사진 선택 ({{ photos.length }}/{{
            maxPhotos
          }})
        </label>
        <small>{{ imageFormats }} · 장당 최대 {{ maxImageMB }}MB</small>
        <button
          v-if="demo && !photos.length"
          class="example"
          type="button"
          :disabled="busy"
          @click="
            photos = [...samples[0].photos];
            warning = '';
            agreed = false;
          "
        >
          예시 사진 2장 넣기
        </button>
        <label
          >이야기 한 줄 (선택)
          <textarea
            v-model="caption"
            maxlength="160"
            rows="3"
            placeholder="함께한 학우들과 선배님께 전하고 싶은 이야기"
            :disabled="busy"
          />
        </label>
        <label class="agree"
          ><input
            v-model="agreed"
            type="checkbox"
            :disabled="busy || !photos.length"
          /><span
            >공유할 권리가 있는 사진이며, 동의받지 않은 얼굴과 개인정보는
            가렸습니다. 삭제할 때까지 사진과 글을 익명으로 공개하는 데
            동의합니다.</span
          ></label
        >
        <p v-if="warning" role="alert">{{ warning }}</p>
        <button class="primary" :disabled="busy || !agreed || !photos.length">
          {{ busy ? "처리 중…" : "익명으로 올리기" }}
        </button>
      </form>
    </dialog>
  </div>
  <Guestbook
    v-if="preview && completed?.length"
    :completed="completed"
    :groups="member.publicLists?.guestbook"
  />
</template>
<style scoped src="../styles/Stories.css"></style>
