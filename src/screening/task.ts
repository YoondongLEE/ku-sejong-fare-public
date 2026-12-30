// 브라우저와 서버가 같은 판독 함수를 쓴다. 증빙 종류마다 없는 필드는 판정 단계에서 확인한다.
import { type TravelLeg } from "./receipts.ts";
export interface ScanDetails {
  role?: string;
  proof?: string;
  known?: boolean;
  conflict?: boolean;
  name?: string;
  department?: string;
  status?: string;
  legs?: TravelLeg[];
}
export interface ScanTask {
  kind: string;
  duplicate?: boolean;
  details: ScanDetails;
}
