// 화면에서 발생한 작업을 서버에 전달하고 완료 시점에 경로와 목록을 갱신한다.
import type { SiteState } from "../models";
import { ref, type Ref } from "vue";
import {
  account,
  actor,
  role,
  api,
  demo,
  switchUser,
  ReservationConflict,
} from "../api";
import { applicationsClosed } from "../home/deadlines";
import { requestNumber } from "../shared/requestNumber";
import type { Navigation } from "./useNavigation";
import type { Session } from "./useSession";

/** 요청이 끝난 시점의 계정과 경로를 확인한 뒤에만 응답을 화면에 반영한다. */
export function useActions(
  m: Ref<SiteState>,
  navigation: Navigation,
  session: Session,
) {
  const { router, route, page, view, homeMember, toBoard, withRequest } =
    navigation;
  const { run, sync, opened, invalidate } = session;
  const modal = ref(false);
  const destination = ref("");

  // 예약 충돌 후 재조회한 상태로 완료·진행 중·본인 예약을 구별한다.
  function offerNotice(id: number) {
    const number = requestNumber(id);
    const row = m.value.rows?.find((r) => r.id === id);
    const availability = m.value.offerAvailability;
    const state = availability?.id === id ? availability.state : undefined;
    if (row?.status === "RECEIVED" || state === "COMPLETED")
      return `${number} 신청은 이미 지원이 완료되었습니다.`;
    if (row?.active)
      return `${number} 신청은 회원님이 이미 예약하셨습니다. ‘내 후원’에서 이어서 진행해 주세요.`;
    if (state === "IN_PROGRESS")
      return `${number} 신청은 다른 졸업생이 먼저 예약해 후원을 진행 중입니다.`;
    if (row?.status === "OPEN" && !row.reported) {
      if (m.value.rows?.some((r) => r.active))
        return "회원님이 진행 중인 후원이 있습니다. ‘내 후원’에서 확인해 주세요.";
      return "";
    }
    return `${number} 신청은 지금 후원할 수 없습니다. 다른 매칭 대기 신청을 확인해 주세요.`;
  }

  // 요청 도중 계정이나 주소가 바뀌면 이전 응답의 계좌를 표시하지 않는다.
  async function send(
    op: string,
    b: Record<string, unknown> & { id?: number; rid?: string } = {},
    url = "",
  ) {
    await run(async () => {
      if (op !== "sponsorPost" && op !== "withdrawSponsor") opened.value = null;
      const startActor = actor.value;
      const startRoute = route.path;
      const data = await api(op, b).catch(async (e) => {
        if (
          e instanceof ReservationConflict &&
          b.id !== undefined &&
          page.value === "fare" &&
          startActor === actor.value
        ) {
          await sync(b.id);
          if (
            page.value === "fare" &&
            startActor === actor.value &&
            m.value.booking
          )
            throw Error(
              offerNotice(b.id) ||
                (b.remaining
                  ? "남은 후원 금액이 변경되었습니다. 금액을 확인한 뒤 다시 예약해 주세요."
                  : e.message),
            );
          throw e;
        }
        if (
          e.message?.includes("일시 중지") ||
          ["changeAccount", "requestAccountFix", "reveal", "sent"].includes(
            op,
          ) ||
          (op === "receive" && b.kind === "dispute") ||
          (op === "cancel" && b.kind === "request") ||
          [
            "approveQuota",
            "reserve",
            "sponsorPost",
            "withdrawSponsor",
          ].includes(op)
        )
          await sync();
        throw e;
      });
      if (startActor !== actor.value || startRoute !== route.path) {
        await sync();
        return;
      }
      if (data.account && b.id !== undefined && b.rid)
        opened.value = {
          id: b.id,
          rid: b.rid,
          account: document.hidden ? null : data.account,
          accountVersion: data.accountVersion,
          revealKey: data.revealKey,
        };
      if (url) await router.push(url);
      await sync();
      if (op === "changeAccount")
        alert(
          "수령 계좌를 수정했습니다." +
            (b.rid ? " 기존 후원자에게 수정 완료 알림을 보냈습니다." : ""),
        );
      if (
        op === "receive" &&
        b.kind === "dispute" &&
        b.id !== undefined &&
        b.rid
      ) {
        alert(
          requestNumber(b.id) +
            " · 예약 #" +
            b.rid.slice(0, 6) +
            (data.repeat
              ? "은 이미 처리됐습니다. 목록을 확인해 주세요."
              : " 입금 확인으로 해당 신고를 해제했습니다."),
        );
      } else if (data.partial)
        alert(
          "이번 후원을 기록했습니다. 남은 금액은 다른 선배가 후원할 수 있습니다.",
        );
      if (op === "enableFunding") alert("분할 후원을 허용했습니다.");
      if (data.cancelled) alert("지원 신청을 취소했습니다.");
      if (op === "report") alert("신고가 접수되었습니다. 운영자가 확인합니다.");
    });
  }

  // 역할과 마감 상태를 확인해 목적지 또는 로그인으로 안내한다.
  function go(r: string) {
    role.value = r;
    const path =
      r === "student"
        ? applicationsClosed(homeMember.value)
          ? "/my"
          : "/request"
        : "/fare";
    if (!demo && !m.value.intake && r === "student") {
      router.push(
        m.value.ended ||
          applicationsClosed(m.value) ||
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

  // 체험 단계를 바꾸기 전에 이동할 화면을 지정한다.
  function demoStep(id: string) {
    if (!demo) return;
    destination.value = id === "s1" ? "/my" : "/fare";
    choose(id);
  }

  // 역할 전환이나 로그아웃 전에 이전 조회 결과를 무효화한다.
  async function choose(id: string) {
    modal.value = false;
    await run(async () => {
      invalidate();
      if (demo) switchUser(id);
      else await account("logout", "", "");
      const dest =
        view.value === "stories"
          ? "/stories"
          : (destination.value === "/carpool" || toBoard.value) &&
              id !== "guest"
            ? "/carpool"
            : id === "op"
              ? "/admin"
              : id.startsWith("d")
                ? withRequest("/fare")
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

  return { modal, destination, offerNotice, send, go, demoStep, choose };
}
