// 데모용 후원 정보와 방명록 묶음을 생성한다.
// The first requests in tools/demo/seed.sql are fictional completed trips.
// Keep the demo's completed list and book in agreement.
const examples = {
  1: {
    name: "김서연",
    department: "경영학부",
    cohort: "09",
    message: "우리 때도 참 추웠는데, 오늘은 더 따뜻했으면 좋겠어요.",
  },
  2: { message: "멀리서도 늘 응원합니다. 고대 세종 파이팅!" },
  3: {
    department: "경제통계학부",
    cohort: "14",
    message: "돌아가는 길엔 꼭 따뜻한 밥 한 끼 챙겨요.",
  },
  4: {
    name: "이준호",
    department: "전자및정보공학과",
    cohort: "03",
    message: "오늘 함께하지 못한 제 몫까지, 고맙습니다.",
  },
  5: {
    name: "박지윤",
    department: "국어국문학과",
    cohort: "12",
    message: "졸업한 지 한참인데도 조치원역이 생각나네요.",
  },
  6: { message: "후배님들의 한 걸음 한 걸음을 응원해요!" },
  7: { name: "한정우", department: "환경시스템공학과", cohort: "05" },
  9: {
    department: "사회학과",
    cohort: "98",
    message: "그날의 우리처럼, 여러분도 오래 기억할 하루가 되기를.",
  },
  10: {
    name: "최지수",
    department: "영어영문학과",
    cohort: "11",
    message: "조심히 올라가요. 오늘 정말 고생 많았습니다.",
  },
  12: { message: "제게도 이런 선배가 있었습니다. 이제 제 차례네요." },
};
// Additional fictional transfers by the same donors, including anonymous gifts.
// The keys refer to fixtures, never to real names or display-field matches.
const repeats = new Map([
  [13, [1, "조치원역까지 가는 길, 따뜻하게 입고 가요."]],
  [14, [1, "다음에는 저도 꼭 함께할게요!"]],
  [15, [1]],
  [16, [4, "멀리서 온 만큼 좋은 추억도 많이 가져가길!"]],
  [17, [4]],
  [18, [5, "기차 놓치지 말고 잘 들어가요."]],
  [19, [3, "한마음으로 모인 후배들이 자랑스럽습니다."]],
  [20, [7]],
  [21, [7]],
  [22, [7]],
  [23, [2, "오늘 고생 많았어요."]],
  [24, [8]],
  [25, [8]],
]);
for (const [id, [donor, message]] of repeats) {
  examples[id] = { ...examples[donor], message };
}

// 데모용 신청과 후원 목록을 구성한다.
function exampleLists(lists) {
  return {
    ...lists,
    completed: lists.completed.map((row) => {
      if (row.id === 84 && !row.thanks)
        return {
          ...row,
          thanks: "덕분에 집까지 무사히 도착했어요. 선배님, 감사합니다!",
        };
      if (row.id === 83 && !row.sponsorPost && !row.sponsors?.length)
        return {
          ...row,
          studentPost: {
            department: "글로벌학부",
            cohort: "25",
            message: "서울에서 친구들과 첫 총회에 참석하러 갑니다!",
          },
          sponsors: [
            {
              department: "경제통계학부",
              cohort: "12",
              name: "김지우",
              message: "저도 첫 총회가 아직 기억나요. 잘 다녀오세요!",
            },
            { message: "함께해 줘서 고마워요. 멀리서 응원할게요." },
          ],
          thanks:
            "두 분 덕분에 마음 편히 다녀왔습니다. 저도 꼭 후배들을 돕고 싶어요.",
        };
      return row.sponsorPost || !examples[row.id]
        ? row
        : { ...row, sponsorPost: examples[row.id] };
    }),
  };
}

// Group only on the demo server. Never send sponsor IDs or a link between
// anonymous and signed messages to the browser.

// 이름 대신 가상 후원자 식별자를 기준으로 메시지를 묶는다.
export function groupSignatures(transfers) {
  const groups = new Map();
  for (const { sponsor, post } of transfers) {
    const department = post?.department?.trim();
    const cohort = post?.cohort?.trim();
    const identity =
      department && cohort
        ? { department, cohort, name: post.name?.trim() || undefined }
        : {};
    const key = sponsor ? JSON.stringify([sponsor, identity]) : Symbol();
    let group = groups.get(key);
    if (!group) {
      group = { ...identity, count: 0, messages: [] };
      groups.set(key, group);
    }
    group.count++;
    const message = post?.message?.trim();
    if (message) group.messages.push(message);
  }
  return [...groups.values()];
}

// 데모 화면에서 사용할 공개 목록을 반환한다.
export async function demoLists(db, lists) {
  const result = exampleLists(lists);
  // Use only the same publicly completed transfers as the request timeline.
  const { rows } = await db.query(`
    select r.req, r.sponsor, fare.completed_post(r) as post
    from fare.reservations r
    join fare.fare_requests q on q.id=r.req
    left join fare.disputes d on d.rid=r.id
    where q.status='RECEIVED' and not q.reported and not fare.part_hold(q.id)
      and (d.rid is null or d.resolved='paid')
      and ((q.multi_at is null and r.seen is not null) or
           (q.multi_at is not null and r.portion is not null and r.sent_at is not null))
    order by r.req, coalesce(r.sent_at, r.seen), r.id`);
  const byRequest = new Map();
  for (const transfer of rows) {
    if (!byRequest.has(transfer.req)) byRequest.set(transfer.req, []);
    byRequest.get(transfer.req).push(transfer);
  }
  const signatures = [];
  for (const row of [...result.completed].reverse()) {
    const paid = byRequest.get(row.id);
    if (row.sponsors?.length) {
      // A split request contributes one signature per successful transfer.
      if (paid?.length === row.sponsors.length) signatures.push(...paid);
      else for (const post of row.sponsors) signatures.push({ post });
    } else {
      signatures.push({
        sponsor:
          paid?.at(-1)?.sponsor ??
          (row.id <= 84
            ? "sample-" + (repeats.get(row.id)?.[0] ?? row.id)
            : null),
        post: row.sponsorPost,
      });
    }
  }
  result.guestbook = groupSignatures(signatures);
  return result;
}
