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
const editing = ref(!props.row.sponsorSavedAt && !props.row.sponsorPost);
const message = ref(props.row.sponsorPost?.message || "");
const publish = ref(false);
const department = ref("");
const cohort = ref("");
const name = ref("");

function populate(info?: Post | null) {
  department.value = info?.department || "";
  cohort.value = info?.cohort || "";
  name.value = info?.name || "";
}
function toggle() {
  populate(publish.value ? props.row.sponsorIdentity || props.prefill : null);
}
function reset() {
  message.value = props.row.sponsorPost?.message || "";
  publish.value = !!props.row.sponsorIdentity;
  populate(props.row.sponsorIdentity);
  editing.value = false;
}
// Refreshes while waiting for the student must not discard an unsaved draft.
watch(() => props.row.sponsorSavedAt, reset);
watch(() => !!props.row.sponsorIdentity, reset);
function save() {
  if (!editable.value) return;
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
function withdraw() {
  emit("send", "withdrawSponsor", { id: props.row.id, rid: props.row.rid });
}
</script>

<template>
  <div class="sponsor-info" v-if="editable || row.sponsorIdentity">
    <form v-if="editable && editing" @submit.prevent="save" autocomplete="off">
      <label
        >선배의 한마디 (선택)
        <input
          v-model="message"
          maxlength="120"
          placeholder="후배에게 전할 응원 한마디"
        />
      </label>
      <small
        >저장하면 후배에게 전달되고, 송금 완료 표시 후 홈에 공개됩니다.
        한마디에는 이름과 연락처를 적지 마세요.</small
      >
      <label class="agree">
        <input type="checkbox" v-model="publish" @change="toggle" />
        후원자 정보 입력 및 공개에 동의합니다. (선택)
      </label>
      <small
        >기본은 익명입니다. 동의하면 송금 완료 표시 후 누구나 홈의 지원 완료
        목록에서 입력한 정보를 볼 수 있습니다.</small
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
          >내 후원에서 공개를 철회할 수 있습니다. 취소·만료 시 삭제되며, 완료
          건은 후원 마감 7일 뒤 파기합니다.</small
        >
        <p v-if="department.trim() && /^[0-9]{2}$/.test(cohort)" class="note">
          {{ department.trim() }} {{ cohort }}학번
          {{ name.trim() ? name.trim() + " " : "" }}선배님이 후원했습니다.
        </p>
      </template>
      <div class="pair">
        <button type="button" @click="reset">
          {{ row.sponsorSavedAt || row.sponsorPost ? "수정 취소" : "건너뛰기" }}
        </button>
        <button
          class="primary"
          :disabled="
            publish && (!department.trim() || !/^[0-9]{2}$/.test(cohort))
          "
        >
          {{ publish ? "후원 정보 저장" : "익명으로 저장" }}
        </button>
      </div>
    </form>
    <template v-else>
      <p v-if="editable" role="status">
        {{ row.sponsorSavedAt ? "저장 완료 · " : ""
        }}{{ row.sponsorIdentity ? "송금 완료 표시 후 공개" : "익명 후원" }}
        <template v-if="row.sponsorIdentity">
          · {{ row.sponsorIdentity.department }}
          {{ row.sponsorIdentity.cohort }}학번
          {{ row.sponsorIdentity.name }}</template
        >
      </p>
      <button v-if="editable" @click="editing = true">
        {{
          row.sponsorSavedAt || row.sponsorPost
            ? "한마디·후원 정보 수정"
            : "한마디·후원 정보 입력"
        }}
      </button>
      <template v-if="row.sponsorIdentity">
        <small
          >공개를 철회하면 이번 후원의 학과·학번·이름이 삭제되고 한마디는
          남습니다.</small
        >
        <button @click="withdraw">후원자 정보 공개 철회</button>
      </template>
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
