// Exercise the actual route handlers without using a real student's account,
// writing to Vercel or sending medical questions to an external service.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = require("node:path");
const root = path.join(__dirname, "..");
function harness() {
  const cache = new Map(),
    files = new Map(),
    calls = [];
  class Conflict extends Error {}
  const blob = {
    BlobPreconditionFailedError: Conflict,
    get: async (key, opts) => {
      assert.equal(opts.access, "private");
      assert.equal(opts.useCache, false);
      const item = files.get(key);
      return item
        ? { stream: item.value, blob: { etag: item.etag }, statusCode: 200 }
        : null;
    },
    put: async (key, value, opts) => {
      assert.equal(opts.access, "private");
      const old = files.get(key);
      if (old?.etag !== opts.ifMatch) throw new Conflict();
      files.set(key, { value, etag: String(Number(old?.etag || 0) + 1) });
    },
  };
  async function fetch(url, opts) {
    if (url === "https://test.invalid/auth/profile/") {
      const id = Number(opts.headers.Authorization.split(" ")[1]);
      if (!id) return Response.json({}, { status: 401 });
      return Response.json({
        user_id: id,
        id: id + 100,
        full_name: "Student " + id,
        is_premium: id !== 3,
        email_verified: id !== 4,
        onboarding_completed: true,
        streak: 3,
      });
    }
    calls.push([url, opts]);
    if (url.startsWith("https://www.ebi.ac.uk/"))
      return Response.json({
        resultList: {
          result: [
            {
              id: "111",
              title: "Test title",
              source: "MED",
              abstractText: "Text used only in an isolated test. ".repeat(8),
            },
            {
              id: "222",
              title: "Another paper",
              source: "MED",
              isRetracted: "Y",
              abstractText: "Retracted. ".repeat(50),
            },
          ],
        },
      });
    assert.equal(url, "https://ai-gateway.vercel.sh/v1/chat/completions");
    return Response.json({
      choices: [
        { finish_reason: "stop", message: { content: "Unknown source [2]." } },
      ],
    });
  }
  function load(name) {
    if (name === "@vercel/blob") return blob;
    if (name.startsWith("node:")) return require(name);
    const id = name.replace(/^@\//, "").replace(/^\.\//, "lib/student/");
    if (cache.has(id)) return cache.get(id);
    const result = {};
    cache.set(id, result);
    const source = fs.readFileSync(path.join(root, id + ".ts"), "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    new Function("exports", "require", "fetch", "process", compiled)(
      result,
      load,
      fetch,
      {
        env: {
          NEXT_PUBLIC_API_URL: "https://test.invalid",
          VERCEL_OIDC_TOKEN: "test-only",
        },
      },
    );
    return result;
  }
  const api = load("app/api/student/[...path]/route");
  async function request(id, path, method = "GET", body) {
    const headers = { "content-type": "application/json" };
    if (id) headers.authorization = "Bearer " + id;
    const res = await api[method](
      new Request("https://test.invalid/" + path, {
        method,
        headers,
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ path: path.split("?")[0].split("/") }) },
    );
    return { status: res.status, ...(await res.json()) };
  }
  return { request, calls, load, files };
}
test("Global requires verified identity, isolates class files and retains concurrent replies", async () => {
  const { request } = harness();
  assert.equal((await request(null, "global")).status, 401);
  assert.equal((await request(4, "global")).status, 403);
  const post = {
    content: "Study music?",
    post_type: "question",
    topic: "music",
    user: 42,
  };
  assert.equal((await request(3, "global", "POST", post)).status, 403);
  assert.equal(
    (await request(1, "global", "POST", { ...post, slide: 12 })).status,
    400,
  );
  assert.equal(
    (
      await request(1, "global", "POST", {
        ...post,
        content: "https://example.org/?token=private",
      })
    ).status,
    400,
  );
  const saved = await request(1, "global", "POST", post);
  assert.equal(saved.user, 1);
  assert.equal(saved.topic, "music");
  assert.equal((await request(2, "global/1", "DELETE")).status, 403);
  await Promise.all(
    [1, 2].map((id) =>
      request(id, "global/1/comment", "POST", { content: "Reply " + id }),
    ),
  );
  await request(2, "global/1/like", "POST", {});
  await request(2, "global/1/like", "POST", {});
  const {
    posts: [row],
  } = await request(3, "global");
  assert.equal(row.is_global, true);
  assert.equal(row.liked, false);
  assert.equal(row.comments_count, 2);
  assert.equal(row.likes_count, 1);
  assert.equal(row.slide, null);
  assert.equal((await request(1, "global/1", "DELETE")).status, 200);
  assert.equal((await request(2, "global")).posts.length, 0);
});
test("preferences stay per account and only schedule reminders when asked", async () => {
  const { request, load } = harness();
  const { reminderTimes } = load("lib/student/preferences");
  const p = await request(1, "habits", "PUT", {
    minutes: 25,
    delay: "often",
    interests: ["music", "music", "bad"],
    user_id: 2,
    time: "21:00",
  });
  assert.deepEqual(reminderTimes(p), []);
  assert.equal((await request(2, "habits")).minutes, 0);
  assert.deepEqual((await request(1, "habits")).interests, ["music"]);
  assert.deepEqual(reminderTimes({ ...p, reminders: "yes" }), [1260, 1290]);
});
test("widget consent, HTML escaping, session times, revocation and rotation", async () => {
  const { request, load } = harness();
  const page = load("app/w/[code]/route");
  const get = (code) => page.GET(null, { params: Promise.resolve({ code }) });
  const now = Date.now();
  const snapshot = {
    sessions: [
      { start: now - 5000, end: now + 100000, title: "<script>demo</script>" },
    ],
    zone: "Africa/Lagos",
    flashcard: { question: "Private question", answer: "Private answer" },
  };
  const { code } = await request(1, "widget", "POST", {
    snapshot,
    showFact: false,
  });
  assert.equal((await request(2, "widget")).code, null);
  const res = await get(code),
    html = await res.text();
  assert.match(res.headers.get("Cache-Control"), /no-store/);
  assert.match(html, /Now/);
  assert.doesNotMatch(html, /Private answer|<script>/);
  assert.match(html, /&lt;script&gt;/);
  const next = await request(1, "widget", "POST", { snapshot, showFact: true });
  assert.equal((await get(code)).status, 404);
  assert.match(await (await get(next.code)).text(), /Private answer/);
  await request(1, "widget", "DELETE");
  assert.equal((await get(next.code)).status, 404);
  assert.equal(
    (await request(1, "widget", "PUT", { snapshot, showFact: true })).status,
    409,
  );
});
test("medical queries never send slide content or identity, and invented citations are withheld", async () => {
  const { request, load, calls } = harness();
  const { validAnswer } = load("lib/student/medicine");
  assert.ok(validAnswer("Test statement [1].", 1));
  assert.ok(!validAnswer("No citation.", 1));
  const result = await request(1, "medicine", "POST", {
    question: "Explain appendicitis",
    slide: "PRIVATE",
  });
  assert.equal(result.answer, null);
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].id, "111");
  assert.equal(calls.length, 2);
  assert.doesNotMatch(
    JSON.stringify(calls),
    /Student 1|Bearer 1|PRIVATE|Retracted/,
  );
  assert.equal(
    (
      await request(1, "medicine", "POST", {
        question: "Patient ID 0123456789",
      })
    ).status,
    400,
  );
  assert.equal(calls.length, 2);
});
