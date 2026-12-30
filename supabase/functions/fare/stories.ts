// 총회 이야기 사진은 모든 업로드가 끝난 뒤 공개한다. 삭제 시에는 공개를 먼저 중지한다.
import { type Body, rpc } from "./database.ts";
import { env } from "./runtime.ts";
import { decode } from "./evidence.ts";

const storyIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// 공개 앨범 사진을 증빙과 구분해 접근한다.
async function storyStore(
  path: string,
  method: string,
  body?: Uint8Array | string,
) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(
    env("SUPABASE_URL") +
      "/storage/v1/object/" +
      (method === "GET" ? "authenticated/" : "") +
      "assembly-stories" +
      path,
    {
      method,
      headers: {
        apikey: key,
        authorization: "Bearer " + key,
        "Content-Type": method === "POST" ? "image/jpeg" : "application/json",
      },
      body: body instanceof Uint8Array ? new Uint8Array(body) : body,
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!res.ok) {
    await res.body?.cancel();
    throw Error("503");
  }
  if (method !== "GET") await res.body?.cancel();
  return res;
}

// 게시물에 연결된 사진 객체를 정리한다.
async function discardStory({ id, count }: Body) {
  const prefixes = Array.from(
    { length: count },
    (_, i) => id + "/" + i + ".jpg",
  );
  await storyStore("", "DELETE", JSON.stringify({ prefixes }));
  await rpc(null, null, "storyClean", { storyId: id }, true);
}

// 정리 대상으로 남은 게시물의 사진 삭제를 처리한다.
export async function sweepStories() {
  const { items } = await rpc(null, null, "storySweep", {}, true);
  await Promise.allSettled(items.map(discardStory));
}

// 공개된 게시물의 사진 순번을 검사하고 해당 이미지를 제공한다.
export async function showStory(req: Request) {
  const params = new URL(req.url).searchParams;
  const storyId = params.get("story"),
    slot = params.get("slot");
  if (
    !storyId ||
    !slot ||
    !storyIdPattern.test(storyId) ||
    !/^[0-3]$/.test(slot) ||
    !(await rpc(null, null, "storyPhoto", { storyId, slot })).visible
  )
    return new Response(null, { status: 404 });
  const res = await storyStore("/" + storyId + "/" + slot + ".jpg", "GET");
  return new Response(res.body, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private,no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// 작성은 사진 저장 후 공개하고 삭제는 먼저 게시물을 숨긴다.
export async function changeStory(
  op: string,
  input: Body,
  author: string,
  call: (action: string, b: Body) => Promise<Body>,
) {
  if (op === "storyDelete") {
    if (
      typeof input.storyId !== "string" ||
      !storyIdPattern.test(input.storyId)
    )
      throw Error("422");
    const item = await call("storyDelete", { author, storyId: input.storyId });
    await discardStory(item).catch(() => {}); // Hidden immediately, cleanup retries on failure.
  } else {
    const { photos, caption, consent } = input;
    if (
      !Array.isArray(photos) ||
      !photos.length ||
      photos.length > 4 ||
      typeof caption !== "string" ||
      caption.length > 160 ||
      consent !== "public-story-v1"
    )
      throw Error("422");
    const { id } = await call("storyStage", {
      author,
      count: photos.length,
      caption: caption.trim(),
      consent,
    });
    // Incomplete uploads never go public. A timed-out publish may have succeeded,
    // so only the database sweep may remove abandoned drafts.
    const files = photos.map((p) => decode(p));
    await Promise.all(
      files.map((file, i) =>
        storyStore("/" + id + "/" + i + ".jpg", "POST", file),
      ),
    );
    await call("storyPublish", { author, storyId: id });
  }
  return await call("stories", { author });
}
