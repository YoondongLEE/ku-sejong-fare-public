// 데모에서만 사용하는 앨범과 가상 게시물 변경을 관리한다.
// Only loaded by the local demo. No application evidence or network upload.
import assembly from "../../tools/demo/winter-assembly.svg";

export type Story = {
  id: string;
  owner?: string;
  caption: string;
  photos: string[];
  created: number;
};
// 사진 게시 테스트에서만 기존 테스트 자산을 사용한다. 일반 데모에서는 게시물을 직접 등록한다.
export const samples: Story[] = import.meta.env.STORY_TEST
  ? [
      {
        id: "together",
        caption: "추운 날, 이렇게 많은 학우들이 한자리에 모였어요.",
        photos: [assembly, "/campus.svg"],
        created: 0,
      },
      {
        id: "picket",
        caption: "집에 돌아와 책상 위에 펼쳐 본 오늘의 피켓.",
        photos: ["/campus.svg", assembly],
        created: 0,
      },
      {
        id: "bus",
        caption: "첫차로 출발해 학교에 도착! 함께 와서 든든했어요.",
        photos: ["/campus.svg"],
        created: 0,
      },
      {
        id: "poster",
        caption: "과방 앞에 붙은 포스터를 보고 친구들과 약속을 잡았어요.",
        photos: [assembly],
        created: 0,
      },
    ]
  : [];
const storeName = "stories";

// 앨범 조회와 작성·삭제 결과를 화면에서 사용할 목록으로 돌려준다.
export async function stories(
  action: "list" | "add" | "remove",
  entry?: Story,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ku-assembly-stories-demo", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(storeName, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<Story[]>((resolve, reject) => {
      const tx = db.transaction(
        storeName,
        action === "list" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore(storeName);
      if (action === "add" && entry) store.add(entry);
      if (action === "remove" && entry) store.delete(entry.id);
      const result = store.getAll();
      tx.oncomplete = () =>
        resolve(result.result.sort((a, b) => b.created - a.created));
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
