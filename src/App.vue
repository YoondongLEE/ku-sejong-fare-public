<script setup lang="ts">
import ContactLink from "./ContactLink.vue";
import { displayTime } from "./deadlines";
import {
  computed,
  ref,
  watch,
  onMounted,
  onUnmounted,
  defineAsyncComponent,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  House,
  CarFront,
  BookOpen,
  ClipboardList,
  HeartHandshake,
  Bell,
  ChevronDown,
  ChevronLeft,
  Check,
  RefreshCw,
  X,
  ShieldCheck,
} from "lucide-vue-next";
import Carpool from "./Carpool.vue";
import Home from "./Home.vue";
import RolePicker from "./RolePicker.vue";
import Submit from "./Submit.vue";
import Records from "./Records.vue";
import Admin from "./Admin.vue";
import Guide from "./Guide.vue";
import Info from "./Info.vue";
import {
  AdminFactorRequired,
  actor,
  role,
  api,
  init,
  demo,
  account,
  switchUser,
  verified,
  factor,
} from "./api";
const DemoVerification =
  import.meta.env.DEV && demo
    ? defineAsyncComponent(() => import("./DemoVerification.vue"))
    : null;
const router = useRouter(),
  route = useRoute();
const titles: Record<string, string> = {
  guide: "이용 안내",
  carpool: "카풀 모집",
  privacy: "개인정보 처리 안내",
  help: "문의 및 신고",
  my: "내 요청",
  fare: "동문 후원",
  sponsorships: "후원 내역",
  request: "교통비 신청",
  attendance: "교통비 신청",
  verify: "자격 인증",
  admin: "관리자 대시보드",
  login: "로그인",
  signup: "회원가입",
  "verify-email": "이메일 인증",
};
if (DemoVerification) titles["demo-verify"] = "자격 인증";
const view = computed(() => String(route.params.view || ""));
const users: Record<string, string> = import.meta.env.DEV
  ? {
      s1: "학생 A",
      s2: "학생 B · 미인증",
      d1: "동문 A",
      d2: "동문 B",
      d3: "동문 C",
      op: "관리자",
    }
  : {};
const m = ref<any>({}),
  opened = ref<any>(),
  busy = ref(false),
  message = ref(""),
  modal = ref(false),
  ready = ref(false),
  email = ref(""),
  password = ref("");
const destination = ref("");
const board = ref<InstanceType<typeof Carpool>>();
const toBoard = computed(
  () => view.value === "carpool" || route.query.next === "carpool",
);
const adminLogin = computed(
  () => view.value === "login" && route.query.next === "admin",
);
const loginLink = computed(() =>
  view.value === "admin"
    ? "/login?next=admin"
    : toBoard.value
      ? "/login?next=carpool"
      : "/login",
);
const factorInput = ref("");
const privacyAgreed = ref(false);
async function unlock() {
  if (!factorInput.value.trim() || busy.value) return;
  await run(async () => {
    factor.value = factorInput.value.trim();
    factorInput.value = "";
    try {
      await sync();
      if (m.value.role !== "admin")
        throw Error("관리자 권한을 확인하시기 바랍니다.");
    } catch (e) {
      factor.value = "";
      throw e;
    }
  });
}
const mine = computed(() =>
  m.value.role === "admin"
    ? "/admin"
    : m.value.role === "alumni"
      ? "/sponsorships"
      : "/my",
);
const nav = computed(
  () =>
    [
      ["/", "홈", House],
      ["/guide", "이용 안내", BookOpen],
      ["/fare", "후원하기", HeartHandshake],
      ["/carpool", "카풀 모집", CarFront],
      [
        mine.value,
        m.value.role === "admin"
          ? "관리자"
          : m.value.role === "alumni"
            ? "내 후원"
            : "내 요청",
        m.value.role === "admin" ? ShieldCheck : ClipboardList,
      ],
    ] as const,
);
const page = computed(() => {
  const v = view.value;
  if (DemoVerification && v === "demo-verify") return v;
  if (
    !titles[v] ||
    ["guide", "help", "privacy", "login", "signup", "verify-email"].includes(v)
  )
    return v;
  if (actor.value === "guest") return v === "carpool" ? v : "guest";
  if (!verified()) return "verify-email";
  if (v === "admin") return m.value.role === "admin" ? "admin" : "factor";
  if (!m.value.role) return "enroll";
  if (v === "carpool") return v;
  if (
    m.value.role === "admin" ||
    (["fare", "sponsorships"].includes(v) && m.value.role !== "alumni") ||
    (["request", "attendance", "my"].includes(v) && m.value.role !== "student")
  )
    return "wrong";
  if (m.value.role === "alumni") return v === "verify" ? "sponsorships" : v;
  if (m.value.verification !== "APPROVED") return "verify";
  if (v === "attendance") return "request";
  return v;
});
const status = computed(() =>
  page.value === "verify" ? m.value.verification : "",
);
let seq = 0;
async function sync() {
  const id = ++seq;
  const publicInfo = ["guide", "help", "privacy", "login"].includes(view.value);
  const me =
    verified() &&
    !(
      !demo &&
      !factor.value &&
      (view.value === "admin" || (publicInfo && !m.value.role))
    );
  const data = await api(
    !me
      ? "summary"
      : view.value === "fare" && m.value.role === "alumni"
        ? "offers"
        : "me",
  ).catch((error) => {
    if (id === seq) throw error;
  });
  if (id !== seq) return;
  if (me && !view.value) Object.assign(data, await api("summary"));
  if (
    me &&
    view.value === "fare" &&
    data.role === "alumni" &&
    m.value.role !== "alumni"
  )
    data.rows = (await api("offers")).rows;
  if (id === seq) {
    m.value = data;
    if (
      opened.value &&
      !data.rows?.some(
        (r: any) => r.id === opened.value.id && r.status === "REVEALED",
      )
    )
      opened.value = null;
  }
}
async function fail(e: any) {
  if (e instanceof AdminFactorRequired && actor.value !== "guest") {
    m.value = {};
    factor.value = "";
    opened.value = null;
    message.value = "";
    await router.replace("/admin");
    return;
  }
  if (
    actor.value !== "guest" &&
    !demo &&
    (e.message?.startsWith("권한") ||
      e.message?.startsWith("다시 로그인") ||
      e.code === "auth/user-token-expired")
  ) {
    m.value = {};
    factor.value = "";
    opened.value = null;
  }
  message.value =
    e.code === "auth/too-many-requests"
      ? "메일 한도 초과 · 잠시 후 다시 시도하시기 바랍니다."
      : e.code
        ? "인증에 실패했습니다. 메일 주소와 비밀번호를 확인하시기 바랍니다."
        : e.message?.match(/[가-힣]/)
          ? e.message
          : "연결 오류 · 새로고침 후 내역을 확인하시기 바랍니다.";
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return false;
  busy.value = true;
  message.value = "";
  try {
    await fn();
    return true;
  } catch (e) {
    await fail(e);
    return false;
  } finally {
    busy.value = false;
  }
}
const refreshLabels = {
  idle: "",
  loading: "새로고침 중",
  success: "새로고침 완료",
  error: "새로고침 실패",
};
const refreshState = ref<keyof typeof refreshLabels>("idle");
let refreshTimer: number | undefined;
let refreshId = 0;
function resetRefresh() {
  refreshId++;
  window.clearTimeout(refreshTimer);
  refreshState.value = "idle";
}
watch([view, actor], resetRefresh);
onUnmounted(resetRefresh);
async function refreshPage() {
  if (busy.value || board.value?.busy || refreshState.value === "loading")
    return;
  window.clearTimeout(refreshTimer);
  const id = ++refreshId;
  refreshState.value = "loading";
  // Keep feedback visible even on a cache hit without delaying the data.
  const [ok] = await Promise.all([
    board.value && actor.value !== "guest" ? board.value.refresh() : run(sync),
    new Promise((resolve) => window.setTimeout(resolve, 450)),
  ]);
  if (id !== refreshId) return;
  refreshState.value = ok ? "success" : "error";
  refreshTimer = window.setTimeout(resetRefresh, 1300);
}
async function send(op: string, b: any = {}, url = "") {
  await run(async () => {
    if (op !== "sponsorPost" && op !== "withdrawSponsor") opened.value = null;
    const startActor = actor.value;
    const startRoute = route.path;
    const data = await api(op, b).catch(async (e) => {
      if (
        e.message?.includes("일시 중지") ||
        ["approveQuota", "reserve", "sponsorPost", "withdrawSponsor"].includes(
          op,
        )
      )
        await sync();
      throw e;
    });
    if (startActor !== actor.value || startRoute !== route.path) {
      await sync();
      return;
    }
    if (data.account) opened.value = { id: b.id, account: data.account };
    if (url) await router.push(url);
    await sync();
    if (op === "report") alert("신고가 접수되었습니다. 운영자가 확인합니다.");
  });
}
function go(r: string) {
  role.value = r;
  const path = r === "student" ? "/request" : "/fare";
  if (!demo && !m.value.intake && r === "student") {
    router.push(
      m.value.ended ||
        (m.value.role === "student" && m.value.verification === "APPROVED")
        ? "/my"
        : m.value.registration
          ? "/verify"
          : "/guide",
    );
    return;
  }
  if (!demo && !m.value.booking && r === "alumni") {
    router.push(m.value.role ? "/sponsorships" : "/fare");
    return;
  }
  if (demo && m.value.role !== r) {
    destination.value = path;
    modal.value = true;
  } else router.push(path);
}
function demoStep(id: string) {
  if (!demo) return;
  destination.value = id === "s1" ? "/my" : "/fare";
  choose(id);
}
async function choose(id: string) {
  modal.value = false;
  await run(async () => {
    ++seq;
    m.value = {};
    opened.value = null;
    if (demo) switchUser(id);
    else await account("logout", "", "");
    const dest =
      (destination.value === "/carpool" || toBoard.value) && id !== "guest"
        ? "/carpool"
        : id === "op"
          ? "/admin"
          : id.startsWith("d")
            ? "/fare"
            : id.startsWith("s")
              ? destination.value === "/my"
                ? "/my"
                : "/request"
              : "/";
    destination.value = "";
    await router.push(dest);
    await sync();
  });
}
const signupMinLength = 15;
async function auth(action: string) {
  if (
    action === "signup" &&
    Array.from(password.value).length < signupMinLength
  ) {
    message.value = `비밀번호를 ${signupMinLength}자 이상 입력해야 합니다.`;
    return;
  }
  await run(async () => {
    if (
      action === "signup" &&
      role.value === "student" &&
      !/^[^@\s]+@korea\.ac\.kr$/i.test(email.value)
    )
      throw Error("고려대학교 재학생은 @korea.ac.kr 주소가 필요합니다.");
    if (!demo && action === "signup" && !(await api("summary")).registration)
      throw Error("현재 신규 가입 기간이 아닙니다.");
    if (action === "signup" && !privacyAgreed.value)
      throw Error("개인정보 처리 안내를 확인하고 동의해야 합니다.");
    if (action === "signup") sessionStorage.role = role.value;
    if (action === "login") {
      factor.value = "";
      m.value = {};
      delete sessionStorage.role;
    }
    await account(action, email.value, password.value);
    password.value = "";
    if (action === "reset" || action === "resend") {
      message.value = demo
        ? "데모에서는 메일을 보내지 않습니다."
        : "메일함과 스팸함을 확인하시기 바랍니다.";
      return;
    }
    if (action === "login" && adminLogin.value && verified()) {
      await router.replace("/admin");
      return;
    }
    if (!verified()) {
      await router.push(
        toBoard.value ? "/verify-email?next=carpool" : "/verify-email",
      );
      if (action === "refresh")
        message.value = "인증 링크를 누른 후 다시 확인하시기 바랍니다.";
      return;
    }
    if (action === "refresh" && sessionStorage.role && !(await api("me")).role)
      await api("join", { role: sessionStorage.role });
    // Resolve the account before rendering the public role registration form.
    m.value = await api("me");
    await router.replace(
      toBoard.value
        ? "/carpool"
        : m.value.role === "alumni"
          ? "/fare"
          : m.value.verification === "APPROVED"
            ? mine.value
            : "/verify",
    );
  });
}
watch(view, () => {
  opened.value = null;
  message.value = "";
  modal.value = false;
  password.value = "";
  factorInput.value = "";
  privacyAgreed.value = false;
  if (ready.value && !busy.value) sync().catch(fail);
});
// Keep the homepage current without reloading private histories and admin data.
let refreshing = false;
async function refreshHome() {
  if (document.hidden || busy.value || refreshing || view.value) return;
  refreshing = true;
  const id = seq;
  try {
    const summary = await api("summary");
    if (id === seq && !view.value && !busy.value)
      m.value = { ...m.value, publicLists: undefined, ...summary };
  } finally {
    refreshing = false;
  }
}
onMounted(async () => {
  await run(async () => {
    await router.isReady();
    await init();
    await sync();
  });
  ready.value = true;
  if (view.value === "verify-email" && actor.value !== "guest" && !demo)
    await auth("refresh");
  setInterval(() => {
    if (!view.value) refreshHome().catch(fail);
    else if (
      !document.hidden &&
      !busy.value &&
      ((view.value === "carpool" && actor.value === "guest") ||
        [
          "my",
          "sponsorships",
          "verify",
          "fare",
          "attendance",
          "request",
          "admin",
        ].includes(view.value))
    )
      sync().catch(fail);
  }, 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) opened.value = null;
    else if (!view.value) refreshHome().catch(fail);
    else if (view.value === "carpool" && actor.value === "guest" && !busy.value)
      sync().catch(fail);
    else if (view.value === "verify-email" && !demo && actor.value !== "guest")
      auth("refresh");
  });
});
</script>
<template>
  <header>
    <div class="wrap between">
      <RouterLink to="/" class="brand"
        ><img
          src="/korea-university.png"
          width="265"
          height="348"
          alt="고려대학교"
        />고대 교통비 지원</RouterLink
      >
      <nav>
        <div class="wrap">
          <RouterLink
            v-for="[url, name, icon] in nav"
            :to="url"
            :class="{ selected: route.path === url }"
            ><component :is="icon" />{{ name }}</RouterLink
          >
        </div>
      </nav>
      <button
        class="switch"
        @click="
          destination = '';
          modal = true;
        "
      >
        <i v-if="demo">DEMO</i
        >{{
          demo
            ? users[actor]?.split(" ·")[0] || "역할 선택"
            : actor === "guest"
              ? "로그인"
              : "내 계정"
        }}<ChevronDown :size="16" />
      </button>
      <RouterLink class="bell" :to="mine" aria-label="알림"
        ><Bell :size="22" /><i v-if="m.message"
      /></RouterLink>
    </div>
  </header>
  <main class="wrap" :class="{ front: !view }">
    <div v-if="message" role="alert" class="note between sticky top-1 z-20">
      {{ message
      }}<button @click="message = ''" aria-label="닫기"><X /></button>
    </div>
    <div v-if="view" class="between heading">
      <button aria-label="홈으로" @click="router.push('/')">
        <ChevronLeft />
      </button>
      <h1>{{ titles[page] || titles[view] || "홈" }}</h1>
      <button
        class="refresh-button"
        :data-state="refreshState"
        aria-label="새로고침"
        :aria-busy="refreshState === 'loading'"
        :disabled="busy || board?.busy || refreshState === 'loading'"
        @click="refreshPage"
      >
        <Check
          v-if="refreshState === 'success'"
          :size="21"
          :stroke-width="2.6"
        />
        <X v-else-if="refreshState === 'error'" :size="21" />
        <RefreshCw v-else :size="19" />
      </button>
    </div>
    <span role="status" class="sr-only">{{ refreshLabels[refreshState] }}</span>
    <div
      v-if="m.message && view && page !== 'demo-verify'"
      class="between note"
    >
      {{ m.message }}<button @click="send('read')">읽음</button>
    </div>
    <fieldset :disabled="busy">
      <p v-if="!ready" class="note">불러오는 중…</p>
      <DemoVerification
        v-else-if="DemoVerification && page === 'demo-verify'"
        @continue="choose"
      />
      <Home v-else-if="!titles[view]" :m="m" @go="go" @send="send" />
      <Carpool
        v-else-if="page === 'carpool'"
        ref="board"
        :key="actor"
        :guest="actor === 'guest'"
        :public-posts="m.publicCarpools"
        :admin="m.role === 'admin'"
        :ended="m.ended"
        :deadline="m.deadline"
      />
      <Guide v-else-if="page === 'guide'" :m="m" @go="go" />
      <Info
        v-else-if="['privacy', 'help'].includes(page)"
        :view="page"
        :m="m"
      />
      <section v-else-if="['wrong', 'guest'].includes(page)">
        <h2>
          {{
            page === "guest"
              ? "로그인이 필요합니다."
              : "현재 계정으로는 이용할 수 없습니다."
          }}
        </h2>
        <p v-if="view === 'admin'">
          관리자 계정으로 로그인한 뒤 추가 인증을 진행합니다.
        </p>
        <p v-else>
          교통비를 신청하려면 ‘재학생’을, 후원하려면 ‘졸업생’을 선택합니다.
        </p>
        <button
          v-if="demo"
          class="primary"
          @click="
            destination = route.path;
            modal = true;
          "
        >
          데모 역할 선택
        </button>
        <RouterLink
          v-if="actor === 'guest' && view !== 'admin'"
          class="btn"
          :to="toBoard ? '/signup?next=carpool' : '/signup'"
          @click="
            view === 'fare' || view === 'sponsorships'
              ? (role = 'alumni')
              : undefined
          "
          >회원가입</RouterLink
        ><RouterLink v-if="actor === 'guest'" class="btn" :to="loginLink"
          >로그인</RouterLink
        >
        <RouterLink v-else class="btn" :to="mine">내 화면으로</RouterLink>
      </section>
      <form
        v-else-if="['signup', 'login', 'enroll'].includes(page)"
        @submit.prevent="
          page === 'enroll'
            ? send(
                'join',
                { role },
                toBoard ? '/carpool' : role === 'alumni' ? '/fare' : '/verify',
              )
            : auth(page)
        "
      >
        <section>
          <h2 v-if="adminLogin">관리자 로그인</h2>
          <h2 v-else-if="page !== 'login'">참여 유형 선택</h2>
          <p v-if="demo">
            가상 시연 · 가상 이메일과 비밀번호만 사용합니다. 기존 계정은
            상단에서 역할을 선택하면 됩니다.
          </p>
          <RolePicker v-if="page !== 'login'" v-model="role" />
          <template v-if="page !== 'enroll'"
            ><label
              >이메일<input required type="email" v-model.trim="email" /></label
            ><label
              >사이트 전용 비밀번호{{
                page === "signup" ? ` (${signupMinLength}자 이상)` : ""
              }}<input
                required
                type="password"
                :minlength="page === 'signup' ? signupMinLength : undefined"
                v-model="password" /></label
          ></template>
          <label v-if="page === 'signup'" class="agree">
            <input type="checkbox" required v-model="privacyAgreed" />
            <span
              >가입과 이메일 인증을 위한
              <RouterLink to="/privacy" target="_blank" rel="noopener"
                >개인정보 처리 안내</RouterLink
              >를 확인하고 수집·이용에 동의합니다.</span
            >
          </label>
          <button class="primary">
            {{
              page === "login"
                ? "로그인"
                : page === "signup"
                  ? "가입하고 이메일 인증"
                  : toBoard
                    ? "카풀 모집으로"
                    : role === "alumni"
                      ? "후원 화면으로"
                      : "학적 인증하기"
            }}
          </button>
          <button v-if="page === 'login'" type="button" @click="auth('reset')">
            비밀번호 재설정
          </button>
          <RouterLink v-else-if="page === 'signup'" class="btn" :to="loginLink"
            >이미 가입했다면 로그인</RouterLink
          >
        </section>
      </form>
      <section v-else-if="page === 'verify-email'">
        <p>
          메일에서 인증 링크를 누른 뒤 이 화면으로 돌아옵니다. 메일이 보이지
          않으면 스팸함을 확인합니다.
        </p>
        <p>다른 기기에서 인증했다면 다시 로그인합니다.</p>
        <RouterLink v-if="actor === 'guest'" class="btn primary" :to="loginLink"
          >다시 로그인</RouterLink
        ><template v-else
          ><button class="primary" @click="auth('refresh')">
            {{ demo ? "가상 인증 완료" : "인증 확인" }}</button
          ><button @click="auth('resend')">인증 메일 재발송</button></template
        >
      </section>
      <section v-else-if="page === 'factor'">
        <form @submit.prevent="unlock">
          <label
            >관리자 추가 인증<input
              type="password"
              autocomplete="off"
              required
              v-model="factorInput"
          /></label>
          <p>
            대시보드 오른쪽 위의 새로고침 버튼을 누르면 목록만 갱신됩니다.
            브라우저를 새로고침하면 추가 인증이 필요합니다.
          </p>
          <button class="primary">인증</button>
        </form>
      </section>
      <Admin
        @refresh="run(sync)"
        v-else-if="page === 'admin'"
        :m="m"
        @send="send"
      />
      <Records
        v-else-if="['my', 'sponsorships', 'fare'].includes(page)"
        :view="page"
        :m="m"
        :opened="opened"
        @demo-step="demoStep"
        @send="send"
      />
      <section
        v-else-if="
          page !== 'request' && ['APPROVED', 'REVIEW'].includes(status)
        "
      >
        <h2>{{ status === "APPROVED" ? "인증 완료" : "심사 대기 중" }}</h2>
        <p v-if="status === 'REVIEW'">
          심사 결과는 이 화면에서 확인할 수 있습니다. 보완 요청을 받으면 다시
          제출합니다.
        </p>
        <RouterLink v-else class="btn primary" to="/request"
          >계속하기</RouterLink
        >
      </section>
      <section
        v-else-if="
          page === 'request' &&
          m.rows.filter((r: any) => r.status !== 'NEEDS_CHANGES').length >= 2
        "
      >
        양방향 신청이 완료되었습니다.<RouterLink class="btn" to="/my"
          >내 요청</RouterLink
        >
      </section>
      <section
        v-else-if="
          ['attendance', 'request'].includes(page) && !demo && !m.intake
        "
        role="status"
      >
        <h2>
          {{
            m.ended
              ? "교통비 접수가 마감되었습니다."
              : "지금은 신청 기간이 아닙니다."
          }}
        </h2>
        <p
          v-if="
            !m.ended &&
            m.registration &&
            m.starts &&
            Date.parse(m.starts) > Date.now()
          "
        >
          {{ displayTime(m.starts) }}부터 교통비 신청이 가능합니다.
        </p>
        <RouterLink class="btn" to="/my">내 요청</RouterLink>
      </section>
      <section v-else-if="m.quotaLocked" role="status">
        <h2>증빙 접수가 일시 중지되었습니다</h2>
        <p>
          잠시 후 다시 시도하시기 바랍니다. 내역 조회, 감사 인사, 신고는 계속
          이용할 수 있습니다.
        </p>
        <ContactLink :contact="m.contact" v-if="!demo" class="btn"
          >카카오톡 오픈채팅으로 문의하기</ContactLink
        >
        <RouterLink class="btn" to="/help">신고 안내</RouterLink>
      </section>
      <template v-else
        ><p class="note" v-if="status === 'NEEDS_CHANGES'">
          보완 요청 · {{ page === "verify" ? m.reason : m.feedback }}
          <template v-if="page === 'verify'">
            <br />보완한 내용이 보이도록 새로 캡처해 제출합니다. 이전과 같은
            파일은 중복으로 처리될 수 있습니다.
          </template>
        </p>
        <Submit :key="actor + page" :view="page" :m="m" @send="send"
      /></template>
    </fieldset>
    <footer>
      <RouterLink to="/privacy">개인정보 처리 안내</RouterLink> ·
      <RouterLink to="/help">신고 안내</RouterLink>
      <template v-if="!demo"> · <ContactLink :contact="m.contact" /></template>
      <p>
        {{ demo ? "데모 · 가상 데이터 전용" : "동문 자율 운영" }} · 학교 공식
        서비스가 아닙니다.
      </p>
    </footer>
  </main>
  <div v-if="modal" class="overlay" @click.self="modal = false">
    <section role="dialog">
      <div class="between">
        <h2>{{ demo ? "데모 역할 선택" : "내 계정" }}</h2>
        <button aria-label="닫기" @click="modal = false"><X /></button>
      </div>
      <template v-if="demo">
        <RouterLink class="btn primary" to="/demo-verify" @click="modal = false"
          >회원가입 · 자격 인증 체험</RouterLink
        >
        <p>
          가상 데이터만 사용합니다. 탭마다 다른 역할로 같은 신청을 확인할 수
          있습니다.
        </p>
        <div class="pair flex-wrap">
          <button v-for="(name, id) in users" @click="choose(String(id))">
            {{ name }}
          </button>
        </div></template
      >
      <RouterLink
        v-if="actor === 'guest'"
        class="btn"
        :to="toBoard ? '/signup?next=carpool' : '/signup'"
        @click="modal = false"
        >회원가입</RouterLink
      ><RouterLink
        v-if="actor === 'guest'"
        class="btn"
        :to="loginLink"
        @click="modal = false"
        >로그인</RouterLink
      ><button v-else @click="choose('guest')">로그아웃</button>
    </section>
  </div>
</template>
