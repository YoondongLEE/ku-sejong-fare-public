// 운영자 응답에서만 제공되는 필드. 일반 목록과 분리해 신고 자료가 공개 화면으로 섞이지 않게 한다.
import type { ScanDetails } from "../screening/task";
import type { Post } from "../funding/PostNotes.vue";
import type { Metric } from "../shared/Quota.vue";
import type { SiteState, TaxiSplit } from "../models";

interface Applicant {
  submittedAt: string;
  email: string;
  post?: Post;
  proofSlots?: Record<string, number>;
  consents?: { terms: boolean; publication: boolean; account: boolean };
}
interface ReviewDetails extends ScanDetails {
  rid?: string;
  openedAt?: string;
  amount?: number;
  direction?: string;
  goal?: number;
  fixReason?: string;
  sent?: boolean;
  corrected?: boolean;
  idMatched?: boolean;
  taxiSplit?: TaxiSplit;
  dispute?: {
    reportedAt: string;
    sentAt?: string;
    reportedBy: string;
    applicant?: Applicant;
    email?: string;
    identity?: Post;
    saved?: boolean;
    accountAvailable?: boolean;
  };
}
export interface ReviewItem {
  kind: string;
  ref: string;
  id: number;
  created: string;
  details: ReviewDetails;
  files?: string[];
  duplicate?: boolean;
  applicant?: Applicant;
  category?: string;
  detail?: string;
  reportId?: string;
  status?: string;
  sponsorPost?: Post;
  studentPost?: Post;
  thanks?: string;
}
// 일반 신고는 조회 결과의 최상위에 상세 내용이 있어 대기열에 넣을 때 변환한다.
type RequestReport = Omit<ReviewItem, "kind" | "ref" | "details"> &
  ReviewDetails & { reportId: string };
export interface AdminData extends SiteState {
  queue: ReviewItem[];
  reports?: RequestReport[];
  serverOCR?: {
    issues?: Record<string, string>;
    enabled: boolean;
    unavailable?: boolean;
    limit: number;
    attempts: number;
    approved: number;
    last_seen: string;
    stop_at: string;
  };
  flags: boolean[];
  quota?: Metric[];
  quotaOwner: boolean;
  quotaLocked: boolean;
  jobs: number;
  failed: number;
  budget: number;
  uploads: number;
  certificateReviewVersion?: number;
  manualDuplicateVersion?: number;
  stats: Record<string, number>;
  authUsers: number | null;
  authFinished?: string;
  cleanerConfigured?: boolean;
  frozenAt?: string;
}
