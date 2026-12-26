<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import {
  ArrowRight,
  CarFront,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  Plus,
  Users,
  X,
} from "lucide-vue-next";
import { api, demo } from "./api";
import { displayTime } from "./deadlines";

interface Ride {
  id: number;
  mine?: boolean;
  closed?: boolean;
  kind: "driver" | "rider";
  origin: string;
  destination: string;
  departure: string;
  seats: number;
  note: string;
  chat?: string | null;
}
const props = defineProps<{
  admin: boolean;
  guest: boolean;
  compact?: boolean;
  publicPosts?: Ride[];
  ended: boolean;
  deadline?: string | null;
}>();
const links = /^https:\/\/open\.kakao\.com\/o\/[a-zA-Z0-9_-]{1,80}$/;
const now = ref(Date.now());
const localMinute = (t: number) =>
  new Date(t + 9 * 3600000).toISOString().slice(0, 16);
const ended = computed(
  () =>
    props.ended ||
    (!!props.deadline && Date.parse(props.deadline) <= now.value),
);
const rides = ref<Ride[]>([]);
const mine = ref(false);
const writing = ref(false);
const busy = ref(false);
const loaded = computed(() =>
  props.guest ? !!props.publicPosts : fetched.value,
);
const fetched = ref(false);
const size = 5;
const limit = ref(size);
const error = ref("");
const notice = ref("");
const visible = computed(() =>
  (props.guest ? (props.publicPosts ?? []) : rides.value).filter(
    (r) =>
      Date.parse(r.departure) > now.value &&
      (mine.value ? r.mine : (!props.compact && props.admin) || !r.closed),
  ),
);
const empty = () => ({
  kind: "driver",
  origin: "",
  destination: "",
  departure: "",
  seats: 1,
  note: "",
  chat: "",
});
const draft = ref(empty());
function toggleForm() {
  writing.value = !writing.value;
  notice.value = error.value = "";
  now.value = Date.now();
}
async function update(op?: string, body?: Record<string, unknown>) {
  if (busy.value || props.guest) return false;
  busy.value = true;
  error.value = "";
  let saved = false;
  try {
    if (op) {
      notice.value = "";
      await api(op, body);
      saved = true;
      if (op === "carpoolCreate") {
        writing.value = false;
        mine.value = false;
        draft.value = empty();
        notice.value = "모집 글을 올렸습니다.";
      } else {
        notice.value =
          op === "carpoolDelete"
            ? "글을 삭제했습니다."
            : body?.closed
              ? "모집을 마감했습니다. 내 글에서 다시 열 수 있습니다."
              : "모집을 다시 열었습니다.";
      }
    }
    rides.value = (await api("carpools")).posts;
    fetched.value = true;
    now.value = Date.now();
    return true;
  } catch (e) {
    if (saved) rides.value = [];
    error.value = saved
      ? "목록을 새로고침해 주세요."
      : e instanceof Error
        ? e.message
        : "목록을 불러오지 못했습니다.";
    return false;
  } finally {
    busy.value = false;
  }
}
function create() {
  const d = draft.value;
  const dep = Date.parse(d.departure + "+09:00");
  if (!d.origin || !d.destination || d.origin === d.destination)
    error.value = "출발지와 도착지를 다르게 입력해 주세요.";
  else if (
    !Number.isFinite(dep) ||
    dep <= Date.now() ||
    (props.deadline && dep > Date.parse(props.deadline))
  )
    error.value = "지금부터 행사 종료 전까지의 출발 시각을 선택해 주세요.";
  else if (!links.test(d.chat))
    error.value =
      "카카오톡 오픈채팅 초대 링크를 확인해 주세요. 예시 https://open.kakao.com/o/Abcd1234";
  else if (
    [d.origin, d.destination, d.note].some((s) =>
      /[0-9]([ .-]*[0-9]){6}|@|:\/\/|www\.|kakao\.com/i.test(s),
    )
  )
    error.value = "장소와 메모에는 전화번호, 이메일, 링크를 적지 마세요.";
  else void update("carpoolCreate", { ...d });
}
function remove(r: Ride) {
  if (confirm(r.origin + " → " + r.destination + " 모집 글을 삭제할까요?"))
    void update("carpoolDelete", { id: r.id });
}
function openChat(e: MouseEvent, r: Ride) {
  if (Date.parse(r.departure) <= Date.now() || ended.value) {
    e.preventDefault();
    now.value = Date.now();
    return;
  }
  if (
    demo &&
    ["demoDriver", "demoRider"].includes(r.chat?.split("/").pop() || "")
  ) {
    e.preventDefault();
    notice.value =
      "예시 글입니다. 실제 글에서는 작성자가 연결한 카카오톡 오픈채팅방이 열립니다.";
  }
}
const refresh = () => update();
defineExpose({ refresh, busy });
let timer: number;
function resume() {
  now.value = Date.now();
  if (!props.guest && !document.hidden && !writing.value && !ended.value)
    void refresh();
}
onMounted(() => {
  if (!props.guest && !ended.value) void refresh();
  timer = window.setInterval(resume, 60000);
  document.addEventListener("visibilitychange", resume);
});
onUnmounted(() => {
  window.clearInterval(timer);
  document.removeEventListener("visibilitychange", resume);
});
</script>

<template>
  <div class="board" :class="compact ? 'compact' : 'stack'">
    <div v-if="compact" class="between feed-heading">
      <h3 id="list-carpool">
        <CarFront :size="19" />카풀 모집
        <span v-if="loaded" class="list-count">{{ visible.length }}건</span>
      </h3>
      <RouterLink to="/carpool">게시판 <ArrowRight :size="16" /></RouterLink>
    </div>
    <p v-if="ended" class="note">카풀 모집이 종료되었습니다.</p>
    <template v-else>
      <div v-if="!compact" class="lead">
        <p>
          재학생과 졸업생이 함께 이용합니다.<br />만날 장소와 탑승 여부는
          오픈채팅에서 정해 주세요.
        </p>
        <button
          v-if="!admin && !guest"
          :class="{ primary: !writing }"
          :disabled="busy"
          :aria-expanded="writing"
          @click="toggleForm"
        >
          <X v-if="writing" :size="18" /><Plus v-else :size="18" />{{
            writing ? "닫기" : "글쓰기"
          }}
        </button>
        <RouterLink v-if="guest" class="btn primary" to="/login?next=carpool"
          >로그인하고 글쓰기</RouterLink
        >
      </div>
      <form v-if="writing && !guest" @submit.prevent="create">
        <section>
          <h2>카풀 모집 글쓰기</h2>
          <div class="pair">
            <button
              type="button"
              v-for="kind in ['driver', 'rider']"
              :key="kind"
              :class="{ primary: draft.kind === kind }"
              :aria-pressed="draft.kind === kind"
              @click="draft.kind = kind"
            >
              {{ kind === "driver" ? "태워드려요" : "차를 구해요" }}
            </button>
          </div>
          <div class="fields">
            <label
              >출발지<input
                required
                v-model.trim="draft.origin"
                maxlength="40"
                placeholder="예) 서울역"
            /></label>
            <label
              >도착지<input
                required
                v-model.trim="draft.destination"
                maxlength="40"
                placeholder="예) 세종캠퍼스"
            /></label>
            <label
              >출발 일시 (한국 시간)<input
                type="datetime-local"
                required
                v-model="draft.departure"
                :min="localMinute(now)"
                :max="deadline ? localMinute(Date.parse(deadline)) : undefined"
            /></label>
            <label
              >{{ draft.kind === "driver" ? "남은 자리" : "탑승 인원" }}
              <select v-model.number="draft.seats">
                <option v-for="n in 8" :key="n" :value="n">{{ n }}명</option>
              </select>
            </label>
          </div>
          <label
            >한마디 (선택)<input
              maxlength="120"
              v-model.trim="draft.note"
              placeholder="만날 장소나 짐 관련 안내를 적어 주세요."
          /></label>
          <label
            >카카오톡 오픈채팅 링크<input
              required
              type="url"
              autocomplete="off"
              v-model.trim="draft.chat"
              maxlength="110"
              placeholder="https://open.kakao.com/o/…"
          /></label>
          <p>
            출발지, 도착지, 출발 시각, 인원과 한마디는 누구나 볼 수 있습니다.
            오픈채팅 링크는 로그인한 회원에게만 공개됩니다. 전화번호나 상세
            주소는 적지 마세요.
          </p>
          <button class="primary" :disabled="busy">모집 글 올리기</button>
        </section>
      </form>
      <p v-if="error" role="alert" class="note">{{ error }}</p>
      <p v-if="notice" role="status" class="note">{{ notice }}</p>
      <template v-if="!writing">
        <div v-if="!compact" class="between bar">
          <h2>
            {{ admin ? "전체 글" : mine ? "내 글" : "모집 중" }}
            <span v-if="loaded">{{ visible.length }}건</span>
          </h2>
          <button
            v-if="!admin && !guest"
            class="plain"
            @click="
              mine = !mine;
              notice = '';
            "
          >
            {{ mine ? "모집 중 보기" : "내 글 보기" }}
          </button>
        </div>
        <p v-if="!loaded && !error" role="status">
          모집 글을 불러오는 중입니다.
        </p>
        <p v-if="compact && loaded && !visible.length" class="no-rides">
          아직 모집 중인 카풀이 없습니다.
        </p>
        <section v-if="!compact && loaded && !visible.length" class="empty">
          <CarFront :size="32" :stroke-width="1.5" />
          <p>
            {{
              mine
                ? "출발 전인 내 글이 없습니다."
                : "아직 모집 중인 카풀이 없습니다."
            }}
          </p>
        </section>
        <article
          v-for="r in compact ? visible.slice(0, limit) : visible"
          :key="r.id"
        >
          <div class="between meta">
            <strong
              ><component
                :is="r.kind === 'driver' ? CarFront : Users"
                :size="17"
              />{{ r.kind === "driver" ? "태워드려요" : "차를 구해요" }}</strong
            >
            <span>{{
              r.closed
                ? "모집 마감"
                : r.kind === "driver"
                  ? r.seats + "자리 남음"
                  : r.seats + "명 탑승 희망"
            }}</span>
          </div>
          <h3>
            <span>{{ r.origin }}</span><ArrowRight
              :size="20"
              aria-label="에서"
            /><span>{{ r.destination }}</span>
          </h3>
          <time :datetime="r.departure"
            >{{ displayTime(r.departure) }} 출발</time
          >
          <p v-if="r.note">{{ r.note }}</p>
          <div class="tools">
            <button
              v-if="!compact && !guest && r.mine"
              :disabled="busy"
              class="plain"
              @click="update('carpoolClose', { id: r.id, closed: !r.closed })"
            >
              {{ r.closed ? "다시 모집" : "모집 마감" }}
            </button>
            <button
              v-if="!compact && !guest && (r.mine || admin)"
              :disabled="busy"
              class="plain"
              @click="remove(r)"
            >
              삭제
            </button>
            <RouterLink v-if="guest" class="btn" to="/login?next=carpool">
              <MessageCircle :size="17" />로그인 후 오픈채팅
            </RouterLink>
            <a
              v-else-if="!r.closed && r.chat && links.test(r.chat)"
              class="btn primary"
              :href="r.chat"
              target="_blank"
              rel="noopener noreferrer"
              @click="openChat($event, r)"
            >
              <MessageCircle :size="17" />오픈채팅
            </a>
          </div>
        </article>
        <button
          v-if="compact && limit < visible.length"
          class="plain more"
          aria-label="카풀 모집 더 보기"
          @click="limit += size"
        >
          더 보기 <ChevronDown :size="16" />
        </button>
        <button
          v-else-if="compact && limit > size"
          class="plain more"
          aria-label="카풀 모집 접기"
          @click="limit = size"
        >
          접기 <ChevronUp :size="16" />
        </button>
        <small v-if="!compact">출발 시간이 지나면 글이 내려갑니다.</small>
      </template>
    </template>
  </div>
</template>

<style scoped>
.fields {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 16px;
}
.fields label {
  min-width: 0;
}
.lead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.lead p,
section p {
  font-size: 15px;
}
.bar {
  border-bottom: 2px solid var(--ink);
  padding-block: 6px;
}
.bar span {
  font:
    600 16px "Pretendard Variable",
    sans-serif;
  color: var(--ku);
  letter-spacing: -0.02em;
}
.empty {
  align-items: center;
  padding: 46px 16px;
  gap: 10px;
}
article {
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 20px 24px;
}
.meta {
  font-weight: 600;
  font-size: 14px;
}
.meta strong,
h3,
.tools {
  display: flex;
  align-items: center;
  gap: 7px;
}
h3 {
  color: var(--ink);
  font-size: 22px;
  line-height: 1.35;
  letter-spacing: -0.045em;
  margin: 14px 0 4px;
}
h3 svg {
  color: var(--ku);
  flex: none;
}
time {
  font-size: 15px;
  font-weight: 550;
}
article p {
  font-size: 15px;
  margin-top: 10px;
}
.tools {
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 16px;
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.plain {
  border: none;
  font-size: 14px;
  padding: 4px 0;
  min-height: 40px;
}
.tools a {
  margin-left: auto;
  min-height: 42px;
  padding: 9px 14px;
}
@media (min-width: 620px) {
  .stack article:not(:has(.plain)) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 20px;
  }
  .stack article:not(:has(.plain)) .meta {
    grid-column: 1 / -1;
  }
  .stack article:not(:has(.plain)) .tools {
    grid-column: 2;
    grid-row: 2 / 5;
    align-self: end;
    padding: 0;
    border: 0;
  }
}
@media (max-width: 550px) {
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .lead {
    flex-wrap: wrap;
  }
  .lead .btn,
  .lead button {
    width: 100%;
  }
  article {
    padding: 16px;
  }
  h3 {
    font-size: 19px;
  }
  .tools {
    gap: 10px;
  }
  .tools a {
    font-size: 14px;
    padding: 9px 11px;
  }
}
.lead .btn {
  flex-shrink: 0;
}
.feed-heading {
  min-height: 44px;
  border-bottom: 1px solid var(--line);
}
.feed-heading h3,
.feed-heading a {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 18px;
}
.feed-heading a {
  min-height: 44px;
  gap: 5px;
  color: var(--ku);
  font-size: 14px;
  font-weight: 650;
}
.list-count {
  padding: 1px 8px;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 650;
  white-space: nowrap;
}
.no-rides {
  text-align: center;
  padding: 26px 0;
}
.compact article {
  padding: 14px 0 8px;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
}
.compact article h3 {
  font-size: 18px;
  margin: 7px 0 2px;
}
.compact article p,
.compact time {
  font-size: 14px;
}
.compact article p {
  margin-top: 5px;
}
.compact .tools {
  border: 0;
  padding: 0;
  margin: 0;
}
.compact .tools a {
  font-size: 14px;
  color: var(--ku);
  padding: 0;
  border: none;
  background: transparent;
}
.more {
  width: 100%;
}
</style>
