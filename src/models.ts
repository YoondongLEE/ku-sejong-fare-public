// 목록에서 공통으로 사용하는 값과 예약 한 건에만 속하는 계좌 열람 결과를 분리한다.
import type { Ride } from "./community/Carpool.vue";
import type { Entry } from "./home/HomeEntries.vue";
import type { Signature } from "./community/Guestbook.vue";
import type { Post } from "./funding/PostNotes.vue";
import type { TravelLeg } from "./screening/receipts";
import type TaxiProgress from "./requests/TaxiProgress.vue";
export type TaxiSplit = InstanceType<typeof TaxiProgress>["$props"]["split"];
export interface OpenedAccount {
  id: number;
  rid: string;
  account: string | null;
  revealKey?: string;
  accountVersion?: number;
}

// 분할 후원에서는 같은 신청 번호 아래 여러 예약이 있을 수 있다.
interface Contribution {
  amount: number;
  at: string;
  rid: string;
  pending: boolean;
  canReport: boolean;
  post?: Post;
}
export interface FareRecord {
  id: number;
  amount: number;
  direction: string;
  status: string;
  rid?: string;
  alias?: string;
  methods?: string;
  reason?: string;
  thanks?: string;
  fixReason?: string;
  goal?: number;
  funded?: number;
  proofCount?: number;
  legs?: TravelLeg[];
  taxiSplit?: TaxiSplit;
  accountVersion?: number;
  cancelVersion?: string;
  revisionVersion?: string;
  expires?: string;
  sponsorSavedAt?: string;
  sponsorIdentity?: Post;
  sponsorPost?: Post;
  studentPost?: Post;
  parts?: Contribution[];
  active?: boolean;
  canDispute?: boolean;
  canEnable?: boolean;
  canThank?: boolean;
  consent?: boolean;
  corrected?: boolean;
  reported?: boolean;
  directTransfer?: boolean;
  demoExample?: boolean;
  demoStudent?: boolean;
}
// 초기 비회원 화면은 정책 응답이 도착하기 전에도 표시할 수 있다.
export interface SiteState {
  rows?: FareRecord[];
  publicCarpools?: Ride[];
  publicLists?: {
    waiting: Entry[];
    completed: Entry[];
    guestbook?: Signature[];
  };
  count?: number;
  waiting?: number;
  total?: number;
  verifiedCounts?: { students: number; alumni: number };
  offerAvailability?: { id: number; state: string };
  quotaLocked?: boolean;
  message?: string;
  reason?: string;
  feedback?: string;
  contact?: string;
  policy?: string;
  purge?: string;
  deadline?: string;
  starts?: string;
  closes?: string;
  venue?: string;
  serverTime?: number;
  screenVersion?: number;
  expenseVersion?: number;
  certificateUploadVersion?: number;
  demoPreview?: boolean;
  demoOffer?: boolean;
  ended?: boolean;
  booking?: boolean;
  intake?: boolean;
  registration?: boolean;
  role?: string;
  verification?: string;
  sharing?: boolean;
  refundTerms?: { version: string; wording: string; expense_wording?: string };
}
export interface RecordState extends SiteState {
  rows: FareRecord[];
}
