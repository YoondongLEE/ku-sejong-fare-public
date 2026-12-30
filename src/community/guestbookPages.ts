// 실제 렌더링 높이를 기준으로 긴 메시지를 이어 붙이며 쪽을 나눈다.
import type { Signature } from "./Guestbook.vue";

export interface BookEntry {
  post: Signature;
  number: number;
  offset: number;
  messages: string[];
}

// 새 쪽에도 들어가지 않는 긴 글만 메시지와 글자 단위로 나눈다.
function splitEntry(entry: BookEntry, fits: (part: BookEntry) => boolean) {
  const remaining = [...entry.messages];
  const parts: BookEntry[] = [];
  let offset = entry.offset;
  while (remaining.length) {
    const part: BookEntry = { ...entry, offset, messages: [] };
    while (
      remaining.length &&
      fits({ ...part, messages: [...part.messages, remaining[0]] })
    ) {
      part.messages.push(remaining.shift()!);
    }
    if (!part.messages.length) {
      const text = remaining[0];
      const chars =
        typeof Intl.Segmenter === "function"
          ? Array.from(new Intl.Segmenter("ko").segment(text), (s) => s.segment)
          : Array.from(text);
      let lo = 0,
        hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (fits({ ...part, messages: [chars.slice(0, mid).join("")] }))
          lo = mid;
        else hi = mid - 1;
      }
      // If the signature alone fills the leaf, start its text on the next one.
      if (!lo && parts.length) lo = 1;
      if (lo) {
        part.messages.push(chars.slice(0, lo).join(""));
        remaining[0] = chars.slice(lo).join("");
        if (!remaining[0]) remaining.shift();
      }
    }
    parts.push(part);
    offset += Math.max(1, part.messages.join("").length);
  }
  return parts;
}

// 방명록 끝부분의 순서와 이어지는 글을 보존하면서 남는 공간을 재분배한다.
function balanceEnd(
  pages: BookEntry[][],
  sizes: Map<BookEntry, number>,
  capacity: number,
  desktop: boolean,
) {
  if (desktop && pages.length % 2) pages.push([]);
  // Spread a short final page across nearby signature-only pages on mobile.
  // Equal-height signatures can move without breaking a message or its order.
  let count = desktop ? 4 : 2;
  if (!desktop) {
    let compact = 0;
    for (let i = pages.length - 1; i >= 0 && compact < 5; i--) {
      if (pages[i].some((row) => row.messages.length || row.offset)) break;
      compact++;
    }
    count = Math.max(count, compact);
  }
  const tail = pages.slice(-count);
  const used = tail.map((leaf) =>
    leaf.reduce((sum, row) => sum + sizes.get(row)!, 0),
  );
  let changed;
  do {
    changed = false;
    for (let i = tail.length - 1; i > 0; i--) {
      const left = tail[i - 1],
        right = tail[i];
      if (left.length < 2 || right[0]?.offset) continue;
      const row = left.at(-1)!;
      const height = sizes.get(row)!;
      if (
        used[i] + height > capacity ||
        (right.length && used[i - 1] - height <= used[i])
      )
        continue;
      right.unshift(left.pop()!);
      used[i - 1] -= height;
      used[i] += height;
      changed = true;
    }
  } while (changed);
  if (pages.at(-1)?.length === 0) pages.pop();
}

// 공개 서명은 서버에서 이미 묶었다. 같은 익명 표시라도 따로 유지한다.
// 한 사람의 글이 다음 쪽까지 이어질 때 offset은 원문에서 소비한 UTF-16 길이다.
// 화면에 나뉜 조각 수로 후원 횟수를 다시 세면 방명록 합계가 부풀려진다.
export function paginate(
  entries: BookEntry[],
  heights: number[],
  capacity: number,
  measure: (part: BookEntry) => number,
  desktop: boolean,
) {
  const pages: BookEntry[][] = [];
  const sizes = new Map<BookEntry, number>();
  let free = 0;

  // 현재 쪽에 남은 공간을 확인하고 항목을 추가한다.
  function append(part: BookEntry, height: number) {
    if (!pages.length || height > free || part.offset) {
      pages.push([]);
      free = capacity;
    }
    pages.at(-1)!.push(part);
    sizes.set(part, height);
    free -= height;
  }
  entries.forEach((entry, i) => {
    let height = heights[i];
    // Use any remaining room for complete messages before turning the page.
    // Keep a single short message together with the donor's signature.
    if (free > 0 && height > free && entry.messages.length > 1) {
      const prefix: BookEntry = { ...entry, messages: [] };
      let prefixHeight = 0;
      for (const message of entry.messages) {
        const next = measure({
          ...prefix,
          messages: [...prefix.messages, message],
        });
        if (next > free) break;
        prefix.messages.push(message);
        prefixHeight = next;
      }
      if (prefix.messages.length) {
        append(prefix, prefixHeight);
        if (prefix.messages.length === entry.messages.length) return;
        entry = {
          ...entry,
          offset: prefix.messages.join("").length,
          messages: entry.messages.slice(prefix.messages.length),
        };
        height = measure(entry);
      }
    }
    if (height <= capacity || !entry.messages.length) append(entry, height);
    else
      for (const part of splitEntry(entry, (p) => measure(p) <= capacity))
        append(part, measure(part));
  });
  balanceEnd(pages, sizes, capacity, desktop);
  return pages;
}
