// 데모 게시물과 서버 게시물을 같은 앨범 형식으로 변환한다.
import { ref } from "vue";
import { actor, api, demo } from "../api";
import type { Story } from "./demoStories";

/** 데모 사진은 브라우저에만 남기고, 운영에서는 게시물 ID와 사진 순번으로 조회한다. */
export function useStorySource() {
  const samples = ref<Story[]>([]);

  // 앨범 조회와 작성·삭제 결과를 화면에서 사용할 목록으로 돌려준다.
  async function stories(
    action: "list" | "add" | "remove",
    s?: Story,
  ): Promise<Story[]> {
    if (import.meta.env.DEV && demo) {
      const local = await import("./demoStories");
      samples.value = local.samples;
      return local.stories(action, s);
    }
    const user = actor.value;
    const { posts } =
      action === "list"
        ? await api("stories")
        : action === "add"
          ? await api("storyPost", {
              caption: s!.caption,
              photos: s!.photos,
              consent: "public-story-v1",
            })
          : await api("storyDelete", { storyId: s!.id });
    return posts.map(
      (r: {
        id: string;
        mine: boolean;
        count: number;
        caption: string;
        created: number;
      }) => ({
        id: r.id,
        owner: r.mine ? user : "public-story",
        caption: r.caption,
        created: r.created,
        photos: Array.from(
          { length: r.count },
          (_, i) =>
            import.meta.env.VITE_API_URL +
            "/storyPhoto?story=" +
            r.id +
            "&slot=" +
            i,
        ),
      }),
    );
  }
  return { samples, stories };
}
