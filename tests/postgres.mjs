import pg from "pg";

// 기본 검사는 메모리 DB를 사용한다. pg.sh가 만든 전용 소켓만 실제 연결에 허용한다.
const socket = process.env.FARE_TEST_SOCKET;
if (
  socket !== undefined &&
  !/^\/(?:private\/)?tmp\/ku-fare\.[a-zA-Z0-9]{6}$/.test(socket)
)
  throw new Error("잘못된 테스트 소켓 경로입니다.");

export const real = socket !== undefined;
export function testPool() {
  if (!real) throw new Error("tests/pg.sh로 실행하세요.");
  return new pg.Pool({
    host: socket,
    port: 55037,
    database: "postgres",
    user: "fare_test",
    ssl: false,
  });
}
