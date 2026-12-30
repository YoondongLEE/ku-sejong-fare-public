import { changeStory } from "../supabase/functions/fare/handler.ts";
import jpeg from "npm:jpeg-js@0.4.4";
import assert from "node:assert/strict";
Deno.test(
  "Gallery publishes only after every JPEG is stored; delete hides before object removal",
  async () => {
    const id = crypto.randomUUID(),
      trace: string[] = [];
    const call = async (op: string, b: any) => {
      trace.push(op);
      assert.equal(b.author, "author");
      assert.ok(!("photos" in b));
      return { id, count: 2 };
    };
    const original = globalThis.fetch;
    const before = Deno.env.get("SUPABASE_URL"),
      key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const url = "https://test.invalid";
    Deno.env.set("SUPABASE_URL", url);
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "local-test");
    const img = jpeg.encode({
      width: 144,
      height: 144,
      data: new Uint8Array(144 * 144 * 4),
    }).data;
    const data = "data:image/jpeg;base64," + btoa(String.fromCharCode(...img));
    const input = {
      photos: [data, data],
      caption: "기억",
      consent: "public-story-v1",
    };
    let fail = false;
    try {
      globalThis.fetch = async (u, options) => {
        const path = String(u).slice(url.length);
        if (path.startsWith("/rest/")) {
          trace.push(JSON.parse(String(options?.body)).op);
          return Response.json({});
        }
        trace.push(options!.method!);
        assert.ok(path.startsWith("/storage/v1/object/assembly-stories"));
        if (options?.method === "POST") {
          assert.ok(options.body instanceof Uint8Array);
          assert.equal(jpeg.decode(options.body).width, 144);
          if (fail) return new Response(null, { status: 503 });
        } else
          assert.deepEqual(JSON.parse(String(options?.body)).prefixes, [
            id + "/0.jpg",
            id + "/1.jpg",
          ]);
        return Response.json({});
      };
      await changeStory("storyPost", input, "author", call);
      assert.deepEqual(trace.splice(0), [
        "storyStage",
        "POST",
        "POST",
        "storyPublish",
        "stories",
      ]);
      await changeStory("storyDelete", { storyId: id }, "author", call);
      assert.deepEqual(trace.splice(0), [
        "storyDelete",
        "DELETE",
        "storyClean",
        "stories",
      ]);
      fail = true;
      await assert.rejects(changeStory("storyPost", input, "author", call));
      assert.ok(!trace.includes("storyPublish"));
    } finally {
      globalThis.fetch = original;
      if (before) Deno.env.set("SUPABASE_URL", before);
      else Deno.env.delete("SUPABASE_URL");
      if (key) Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", key);
      else Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    }
  },
);
