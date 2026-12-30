<!-- 공통 헤더와 메뉴를 유지하고 인증과 경로에 맞는 화면 한 곳에 상태를 전달한다. -->
<script setup lang="ts">
import type { SiteState, RecordState } from "./models";
import type { AdminData } from "./admin/types";
import { computed, ref, defineAsyncComponent } from "vue";
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  Check,
  RefreshCw,
  X,
} from "lucide-vue-next";
import { actor, role, demo } from "./api";
import { applicationsClosed, displayTime } from "./home/deadlines";
import ContactLink from "./shared/ContactLink.vue";
import { useNavigation } from "./app/useNavigation";
import { useSession } from "./app/useSession";
import { useActions } from "./app/useActions";
import { useRefresh } from "./app/useRefresh";
import AccountForms from "./app/AccountForms.vue";
import Carpool from "./community/Carpool.vue";
import Home from "./home/Home.vue";
import Submit from "./requests/Submit.vue";
import Records from "./funding/Records.vue";
import Admin from "./admin/Admin.vue";
import Guide from "./shared/Guide.vue";
import Info from "./shared/Info.vue";
const DemoVerification =
  import.meta.env.DEV && demo
    ? defineAsyncComponent(() => import("./demo/DemoVerification.vue"))
    : null;
const DemoAccount =
  import.meta.env.DEV && demo
    ? defineAsyncComponent(() => import("./demo/DemoAccount.vue"))
    : null;
const ClosingHome = defineAsyncComponent(() => import("./home/ClosingHome.vue"));
const ServiceCredits = defineAsyncComponent(
  () => import("./home/ServiceCredits.vue"),
);
const Stories = defineAsyncComponent(() => import("./community/Stories.vue"));
const users: Record<string, string> = import.meta.env.DEV
  ? {
      s1: "학생 A",
      s2: "학생 B · 미인증",
      s3: "학생 C · 동승자",
      s4: "학생 D · 동승자",
      d1: "동문 A",
      d2: "동문 B",
      d3: "동문 C",
      op: "관리자",
    }
  : {};

// 루트에서는 같은 응답과 반응형 참조를 각 기능에 한 번씩 연결한다.
const m = ref<SiteState>({});
// 비로그인 초기 응답에는 심사 대기열과 개인 신청 목록이 없다.
function hasQueue(state: SiteState): state is AdminData {
  return (
    state.role === "admin" &&
    "queue" in state &&
    Array.isArray(state.queue) &&
    "flags" in state &&
    Array.isArray(state.flags)
  );
}
function hasRecords(state: SiteState): state is RecordState {
  return Array.isArray(state.rows);
}
const lists = computed(() => m.value.publicLists);
// 세션과 작업 처리기가 동일한 경로와 회원 상태를 참조하도록 한 번씩만 생성한다.
const navigation = useNavigation(m, {
  verification: !!DemoVerification,
  account: !!DemoAccount,
});
const {
  route,
  router,
  titles,
  view,
  homeMember,
  closingMenu,
  closingHome,
  alignedMenu,
  homeLink,
  menuLink,
  signupLink,
  loginLink,
  mine,
  nav,
  page,
  revision,
  status,
  selectedRequest,
} = navigation;
const session = useSession(m, navigation);
const { opened, busy, message, run, sync, offersReady } = session;
const { modal, destination, offerNotice, send, go, demoStep, choose } =
  useActions(m, navigation, session);
const { ready, refreshLabels, refreshState, refreshDisabled, refreshPage } =
  useRefresh(m, navigation, session, modal);
</script>
<template>
  <header>
    <div class="wrap between">
      <RouterLink :to="homeLink" class="brand"
        ><img
          src="/korea-university.png"
          width="265"
          height="348"
          alt="고려대학교"
        />고대 총회 지원</RouterLink
      >
      <nav :class="{ 'aligned-menu': alignedMenu }">
        <div class="wrap">
          <RouterLink
            v-for="[url, name, icon] in nav"
            :to="menuLink(url)"
            :aria-haspopup="url === '#hearts' ? 'dialog' : undefined"
            :class="{
              selected:
                url === '#hearts'
                  ? route.hash === url
                  : route.path === url && route.hash !== '#hearts',
            }"
          >
            <component :is="icon" />
            <span>{{ name }}</span>
          </RouterLink>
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
  <!-- 경로가 바뀌어도 헤더와 하단 메뉴는 유지하고 본문만 교체한다. -->
  <main class="wrap" :class="{ front: !view || view === 'stories' }">
    <div v-if="message" role="alert" class="note between sticky top-1 z-20">
      {{ message
      }}<button @click="message = ''" aria-label="닫기"><X /></button>
    </div>
    <div v-if="view" class="between heading">
      <button aria-label="홈으로" @click="router.push(homeLink)">
        <ChevronLeft />
      </button>
      <h1>{{ titles[page] || titles[view] || "홈" }}</h1>
      <button
        class="refresh-button"
        :data-state="refreshState"
        aria-label="새로고침"
        :aria-busy="refreshState === 'loading'"
        :disabled="refreshDisabled"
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
      v-if="
        m.message && view && page !== 'demo-verify' && page !== 'demo-account'
      "
      class="between note"
    >
      {{ m.message }}<button @click="send('read')">읽음</button>
    </div>
    <fieldset :disabled="busy">
      <p v-if="!ready" class="note">불러오는 중…</p>
      <DemoAccount v-else-if="DemoAccount && page === 'demo-account'" />
      <DemoVerification
        v-else-if="DemoVerification && page === 'demo-verify'"
        @continue="choose"
      />
      <ClosingHome v-else-if="closingHome" :member="homeMember" :lists="lists">
        <Stories
          preview
          :key="actor"
          :member="m"
          :completed="lists?.completed"
        />
      </ClosingHome>
      <Home
        v-else-if="!titles[view]"
        :m="homeMember"
        :lists="lists"
        @go="go"
        @send="send"
      >
        <Stories
          preview
          :key="actor"
          :member="m"
          :completed="lists?.completed"
        />
      </Home>
      <Stories
        v-else-if="page === 'stories'"
        :key="actor"
        :member="m"
        :completed="lists?.completed"
        @try-student="choose('s1')"
      />
      <Carpool
        v-else-if="page === 'carpool'"
        ref="board"
        :key="actor"
        :guest="actor === 'guest'"
        :public-posts="m.publicCarpools"
        :admin="m.role === 'admin'"
        :ended="!!m.ended"
        :deadline="m.deadline"
      />
      <Guide v-else-if="page === 'guide'" :m="homeMember" @go="go" />
      <Info
        v-else-if="['privacy', 'help'].includes(page)"
        :view="page"
        :m="m"
      />
      <section
        v-else-if="
          (closingMenu &&
            view === 'fare' &&
            ['guest', 'wrong'].includes(page)) ||
          (m.ended &&
            (['signup', 'enroll', 'verify'].includes(page) ||
              (['guest', 'wrong'].includes(page) &&
                ['request', 'attendance', 'verify'].includes(view))))
        "
        role="status"
      >
        <h2>신청과 후원이 종료되었습니다.</h2>
        <p>함께해 주셔서 감사합니다.</p>
        <RouterLink class="btn" :to="homeLink">홈으로</RouterLink>
      </section>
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
        <p v-else-if="m.ended">
          기존 계정으로 로그인해 내역을 확인할 수 있습니다.
        </p>
        <p v-else-if="page === 'guest' && view === 'fare' && selectedRequest">
          졸업생 계정으로 로그인하면 선택한 신청을 후원 게시판에서 볼 수
          있습니다.
        </p>
        <p v-else>
          지원을 신청하려면 ‘재학생’을, 후원하려면 ‘졸업생’을 선택합니다.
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
          v-if="actor === 'guest' && view !== 'admin' && !m.ended"
          class="btn"
          :to="signupLink"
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

      <AccountForms
        v-else-if="
          ['login', 'signup', 'enroll', 'verify-email', 'factor'].includes(page)
        "
        :navigation="navigation"
        :session="session"
        :send="send"
      />
      <Admin
        @refresh="run(sync)"
        v-else-if="page === 'admin' && hasQueue(m)"
        :m="m"
        @send="send"
      />
      <template v-else-if="['my', 'sponsorships', 'fare'].includes(page)">
        <p v-if="page === 'fare' && !offersReady" class="note">
          {{
            message
              ? "후원 목록을 다시 불러와 주세요."
              : "후원 목록을 불러오는 중…"
          }}
        </p>
        <p
          v-else-if="
            page === 'fare' &&
            m.booking &&
            selectedRequest &&
            !message &&
            offerNotice(selectedRequest)
          "
          role="status"
          class="note"
        >
          {{ offerNotice(selectedRequest) }}
        </p>
        <!-- Keep unsaved sponsor messages when returning to the offers list. -->
        <Records
          v-if="hasRecords(m)"
          v-show="page !== 'fare' || offersReady"
          :view="page"
          :selected-request="selectedRequest"
          :m="m"
          :opened="opened"
          @demo-step="demoStep"
          @send="send"
        />
      </template>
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
        <RouterLink
          v-else-if="applicationsClosed(m)"
          class="btn primary"
          to="/my"
          >내 요청 보기</RouterLink
        >
        <RouterLink v-else class="btn primary" to="/request"
          >계속하기</RouterLink
        >
      </section>
      <section
        v-else-if="
          page === 'request' && route.query.revise !== undefined && !revision
        "
      >
        보완할 신청을 찾을 수 없습니다. 내 요청에서 상태를
        확인하세요.<RouterLink class="btn" to="/my">내 요청</RouterLink>
      </section>
      <section
        v-else-if="['attendance', 'request'].includes(page) && !m.intake"
        role="status"
      >
        <h2>
          {{
            m.ended || applicationsClosed(m)
              ? "신규 지원 신청이 마감되었습니다."
              : "지금은 신청 기간이 아닙니다."
          }}
        </h2>
        <p
          v-if="
            !m.ended &&
            m.registration &&
            m.starts &&
            Date.parse(m.starts) > (m.serverTime ?? Date.now())
          "
        >
          {{ displayTime(m.starts) }}부터 지원 신청이 가능합니다.
        </p>
        <p v-if="applicationsClosed(m) && m.booking">
          기존 신청은 계속 후원받을 수 있습니다.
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
        <Submit
          :key="actor + page + (revision?.id ?? '')"
          :revision="revision"
          :view="page"
          :m="m"
          @send="send"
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
      <ServiceCredits v-if="closingHome" />
    </footer>
  </main>
  <div v-if="modal" class="overlay" @click.self="modal = false">
    <section role="dialog">
      <div class="between">
        <h2>{{ demo ? "데모 역할 선택" : "내 계정" }}</h2>
        <button aria-label="닫기" @click="modal = false"><X /></button>
      </div>
      <template v-if="demo">
        <RouterLink class="btn" to="/demo-account" @click="modal = false"
          >계좌 수정 요청 체험</RouterLink
        >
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
        v-if="actor === 'guest' && !m.ended"
        class="btn"
        :to="signupLink"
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
