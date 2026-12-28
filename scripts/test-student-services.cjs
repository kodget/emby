// Exercise the actual route handlers without using a real student's account,
// writing to Vercel or sending medical questions to an external service.
const test = require("node:test");
const assert = require("node:assert/strict");
const { harness } = require("./isolated-student-routes.cjs");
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
  const { reminderTimes, studyInProgress } = load("lib/student/preferences");
  const p = await request(1, "habits", "PUT", {
    minutes: 25,
    delay: "often",
    interests: ["music", "music", "bad"],
    user_id: 2,
    time: "21:00",
  });
  assert.deepEqual(reminderTimes(p), []);
  assert.deepEqual(
    reminderTimes({ ...p, reminders: "yes", followUps: false }),
    [1260],
  );
  for (const path of [
    "/read/lecture/1",
    "/flashcards/study",
    "/decks/personal/12",
    "/quiz/attempt/1",
    "/session",
  ])
    assert.equal(studyInProgress(path), true);
  for (const path of ["/decks", "/study-plan", "/quiz/history", "/community"])
    assert.equal(studyInProgress(path), false);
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
  const { request, calls } = harness();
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
test("a new batch keeps earlier discussions visible and thread links load only the requested post", async () => {
  const { request } = harness();
  for (let id = 1; id <= 51; id++) {
    const post = await request(1, "global", "POST", {
      content: "Question " + id,
      post_type: "question",
    });
    assert.equal(post.id, id);
  }
  const fresh = await request(2, "global");
  assert.equal(fresh.page, 0);
  assert.deepEqual(
    fresh.posts.slice(0, 3).map((row) => row.id),
    [51, 50, 49],
  );
  const one = await request(2, "global?post=27");
  assert.deepEqual(
    one.posts.map((row) => row.id),
    [27],
  );
  await request(1, "global/51", "DELETE");
  assert.equal((await request(2, "global")).posts[0].id, 50);
  assert.deepEqual((await request(2, "global?post=51")).posts, []);
});
test("a login email is never used as a Global display name", async () => {
  const { request } = harness([
    {
      user_id: 11,
      full_name: "",
      username: "student@example.test",
      email_verified: true,
      onboarding_completed: true,
      is_premium: true,
    },
  ]);
  const saved = await request(11, "global", "POST", {
    content: "Study group?",
    post_type: "question",
  });
  assert.equal(saved.user_name, "Medical student");
});

test("Axo checks each statement and uses the cited text from the paper, not model-supplied titles", async () => {
  const { load } = harness();
  const { indexEvidence, citedAnswer } = load("lib/student/evidence");
  const papers = indexEvidence([
    {
      id: "8",
      title: "First paper",
      year: "2025",
      abstract:
        "The review included two classes. The second group scored 82.5% on the quiz.",
    },
    {
      id: "9",
      title: "Second paper",
      year: "2026",
      abstract: "The review examined a different class.",
    },
  ]);
  const checked = citedAnswer(
    "The second review studied a different class. [3] The quiz score was 82.5% [2]. Both studies looked at classes [1, 3].",
    papers,
  );
  assert.equal(
    checked.answer,
    "The second review studied a different class [1]. The quiz score was 82.5% [2]. Both studies looked at classes [2][1].",
  );
  assert.deepEqual(
    checked.sources.map((s) => s.id),
    ["9", "8"],
  );
  assert.deepEqual(checked.sources[1].passages, [
    "The second group scored 82.5% on the quiz.",
    "The review included two classes.",
  ]);
  for (const bad of [
    "[1]",
    "No citation.",
    "A claim [1]. Another claim.",
    "No source here. A later sentence [2].",
    "A claim [7].",
    "They scored 97% [2].",
    "They scored 82.5% [1].",
    "A claim [1]. https://example.test [2].",
    "INSUFFICIENT",
    "A statement [1] [33].",
  ])
    assert.equal(citedAnswer(bad, papers), null, bad);
  const { request, calls } = harness(
    undefined,
    "The paper describes an isolated test [1].",
  );
  const result = await request(1, "medicine", "POST", {
    question: "Explain the paper",
  });
  assert.equal(result.answer, "The paper describes an isolated test [1].");
  assert.deepEqual(result.sources, [
    {
      id: "111",
      title: "Test title",
      year: "",
      passages: ["Text used only in an isolated test."],
    },
  ]);
  assert.equal(
    JSON.parse(JSON.parse(calls[1][1].body).messages[1].content).articles[0]
      .passages[0].number,
    1,
  );
});
