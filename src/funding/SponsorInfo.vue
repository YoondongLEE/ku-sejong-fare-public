<!-- 후원자의 공개 범위와 응원 글을 편집하거나 공개를 철회한다. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Post } from "./PostNotes.vue";

const props = defineProps<{
  row: {
    id: number;
    rid: string;
    status: string;
    reported: boolean;
    sponsorPost?: Post | null;
    sponsorIdentity?: Post | null;
    sponsorSavedAt?: string | null;
  };
  prefill?: Post;
  expired: boolean;
}>();
const emit = defineEmits(["send"]);
const editable = computed(
  () =>
    !props.expired &&
    !props.row.reported &&
    ["RESERVED", "REVEALED", "SENT"].includes(props.row.status),
);
const skipped = ref(false);
const message = ref("");
const publish = ref(false);
const department = ref("");
const cohort = ref("");
const name = ref("");
const saved = computed(() => {
  const { sponsorSavedAt, sponsorPost, sponsorIdentity } = props.row;
  return (
    !!sponsorSavedAt &&
    message.value.trim() === (sponsorPost?.message || "") &&
    publish.value === !!sponsorIdentity &&
    (!sponsorIdentity ||
      (department.value.trim() === sponsorIdentity.department &&
        cohort.value === sponsorIdentity.cohort &&
        name.value.trim() === (sponsorIdentity.name || "")))
  );
});

// 현재 공개 설정을 편집용 입력값으로 복사한다.
function populate(info?: Post | null) {
  department.value = info?.department || "";
  cohort.value = info?.cohort || "";
  name.value = info?.name || "";
}

// 공개할 항목의 선택 상태를 바꾼다.
function toggle() {
  populate(publish.value ? props.row.sponsorIdentity || props.prefill : null);
}

// 공개 정보 입력 상태를 다시 설정한다.
function reset() {
  message.value = props.row.sponsorPost?.message || "";
  publish.value = !!props.row.sponsorIdentity;
  populate(props.row.sponsorIdentity);
  skipped.value = false;
}
// Ignore routine refreshes so they don't discard a draft.
watch(
  [() => props.row.sponsorSavedAt, () => !!props.row.sponsorIdentity],
  reset,
  {
    immediate: true,
  },
);

// 저장하지 않은 변경을 취소한다.
function cancelEdit() {
  reset();
  skipped.value = !props.row.sponsorSavedAt && !props.row.sponsorPost;
}

// 입력한 내용을 검사하고 저장 요청을 전달한다.
function save() {
  if (!editable.value || saved.value) return;
  emit("send", "sponsorPost", {
    id: props.row.id,
    rid: props.row.rid,
    message: message.value.trim(),
    ...(publish.value
      ? {
          publication: "sponsor-v1",
          department: department.value.trim(),
          cohort: cohort.value,
          name: name.value.trim() || undefined,
        }
      : {}),
  });
}

// 공개 철회 의사를 확인하고 해당 후원 글을 내린다.
function withdraw() {
  emit("send", "withdrawSponsor", { id: props.row.id, rid: props.row.rid });
}
</script>

<template>
  <div class="sponsor-info" v-if="editable || row.sponsorIdentity">
    <form v-if="editable && !skipped" @submit.prevent="save" autocomplete="off">
      <label
        >선배의 한마디 (선택)
        <input
          v-model="message"
          maxlength="120"
          placeholder="후배에게 전할 응원 한마디"
        />
      </label>
      <small
        >저장하면 후배에게 전달되고, 송금 완료 표시 후 홈의 지원 완료 목록과
        방명록에 공개됩니다. 한마디에는 이름과 연락처를 적지 마세요.</small
      >
      <label class="agree">
        <input type="checkbox" v-model="publish" @change="toggle" />
        후원자 정보 입력 및 공개에 동의합니다. (선택)
      </label>
      <small
        >기본은 익명입니다. 동의하면 송금 완료 표시 후 누구나 홈의 지원 완료
        목록과 방명록에서 입력한 정보를 볼 수 있습니다.</small
      >
      <template v-if="publish">
        <label
          >학과·학부
          <input
            v-model="department"
            maxlength="50"
            required
            placeholder="예시) 경영학부"
          />
        </label>
        <div class="identity">
          <label
            >입학 연도 끝 두 자리
            <input
              v-model="cohort"
              inputmode="numeric"
              required
              pattern="[0-9]{2}"
              maxlength="2"
              placeholder="예시) 19"
            />
          </label>
          <label
            >이름 (선택)
            <input v-model="name" maxlength="30" placeholder="생략 가능" />
          </label>
        </div>
        <small
          >공개 동의를 해제하고 저장하면 익명으로 변경됩니다. 취소·만료 시
          삭제되며, 완료 건은 후원 마감 7일 뒤 파기합니다.</small
        >
        <p v-if="department.trim() && /^[0-9]{2}$/.test(cohort)" class="note">
          {{ department.trim() }} {{ cohort }}학번
          {{ name.trim() ? name.trim() + " " : "" }}선배님이 후원했습니다.
        </p>
      </template>
      <div class="pair">
        <button type="button" @click="cancelEdit" :disabled="saved">
          {{ row.sponsorSavedAt || row.sponsorPost ? "수정 취소" : "건너뛰기" }}
        </button>
        <button
          class="primary"
          aria-live="polite"
          :disabled="
            saved ||
            (publish && (!department.trim() || !/^[0-9]{2}$/.test(cohort)))
          "
        >
          {{
            saved ? "저장 완료" : publish ? "후원 정보 저장" : "익명으로 저장"
          }}
        </button>
      </div>
    </form>
    <button v-else-if="editable" @click="skipped = false">
      한마디·후원 정보 입력
    </button>
    <template v-else-if="row.sponsorIdentity">
      <small
        >익명으로 변경하면 이번 후원의 학과·학번·이름만 삭제됩니다. 한마디는
        남습니다.</small
      >
      <button @click="withdraw">익명으로 변경</button>
    </template>
  </div>
</template>

<style scoped>
.sponsor-info,
form,
.identity {
  display: grid;
  gap: 12px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.sponsor-info {
  border-top: 1px solid var(--line);
  padding-top: 18px;
}
.identity {
  grid-template-columns: 1fr 1fr;
}
small {
  line-height: 1.6;
}
@media (max-width: 420px) {
  .identity {
    grid-template-columns: 1fr;
  }
}
</style>
