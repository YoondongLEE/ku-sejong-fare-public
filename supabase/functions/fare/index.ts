// 서버의 HTTP 요청을 공통 처리기에 연결한다.
import { handle } from "./handler.ts";
Deno.serve(handle);
