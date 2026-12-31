import { test, expect, type Page, type Route } from "@playwright/test";

const profile = {
  id: 12,
  user_id: 42,
  username: "uploader",
  full_name: "Test Uploader",
  email: "uploader@example.test",
  photo_url: null,
  class_role: "material_uploader",
  school_name: "Test School",
  set_name: "Year 1",
  class_group: 1,
  study_phase: "preclinical",
  study_stage: "bms",
  on_posting: false,
  class_code: "123456",
  email_verified: true,
  onboarding_completed: true,
  class_head_verified: false,
  class_head_verification_requested: false,
  class_head_rejection_reason: "",
  can_access_app: true,
  is_premium: false,
  subscription_tier: "free",
  subscription_expires_at: null,
  streak: 0,
  is_staff: false,
  is_superuser: false,
};
const subject = { id: "anatomy", name: "Anatomy", class_group: 1 };
const block = {
  id: "upper",
  subject: "anatomy",
  name: "Upper limb",
  sub_blocks: [],
  topics: [],
};
const sub = { id: "hand", block: "upper", name: "Hand" };
const topic = {
  id: "opaque-topic-42",
  block: "upper",
  sub_block: "hand",
  name: "Bones",
};

const catalogue = {
  group: { id: 1, name: "Test School · Year 1" },
  subjects: [subject, { id: "physiology", name: "Physiology" }],
  blocks: [block], sub_blocks: [sub], topics: [topic],
  files: [
    { kind: "slide", id: "practice-deck", title: "Saved anatomy deck", subject: subject.id, block: block.id, sub_block: sub.id, topic: topic.id },
    { kind: "material", id: "hand-notes", title: "Tutorial handout", subject: subject.id, block: block.id, sub_block: sub.id, topic: topic.id },
  ],
};

async function fixtures(
  page: Page,
  handler?: (route: Route, url: URL) => Promise<boolean | void>,
  identity = profile,
) {
  await page.addInitScript((user) => {
    sessionStorage.setItem("token", "isolated-browser-access");
    sessionStorage.setItem("refreshToken", "isolated-browser-refresh");
    if (!sessionStorage.getItem("user")) sessionStorage.setItem("user", JSON.stringify(user));
  }, identity);
  await page.routeWebSocket("ws://127.0.0.1:8600/**", () => {});
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/student/")) {
      if (await handler?.(route,url)) return;
      if (url.pathname === "/api/student/habits") return route.fulfill({json:{}});
      return route.fulfill({status:404,json:{}});
    }
    if (url.origin === new URL(test.info().project.use.baseURL!).origin)
      return route.continue();
    if (url.origin !== "http://127.0.0.1:8600") return route.abort();
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
        },
      });
    if (await handler?.(route, url)) return;
    const data: Record<string, unknown> = {
      "/auth/profile/": identity,
      "/api/quiz-attempts/practice-catalogue/": catalogue,
      "/api/subjects/": [subject],
      "/api/blocks/": [block],
      "/api/credits/balance/": { balance: 20 },
      "/api/sub-blocks/": [sub],
      "/api/topics/": [topic],
      "/api/topics/opaque-topic-42/": topic,
      "/api/blocks/upper/": block,
      "/api/sub-blocks/hand/": sub,
    };
    await route.fulfill({ json: data[url.pathname] ?? [] });
  });
}

test("mock exams choose explicit scopes, show shortages and recheck availability at start", async ({
  page,
}) => {
  test.setTimeout(120000);
  const requested: string[] = [];
  let starts = 0;
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/quiz-attempts/mock-options/") {
        requested.push(
          `${url.searchParams.get("scope_type")}:${url.searchParams.get("scope_id")}`,
        );
        await route.fulfill({
          json: {
            available: {
              easy: { mcq: 5, theory: 2 },
              medium: { mcq: 3, theory: 1 },
              hard: { mcq: 1, theory: 0 },
            },
          },
        });
        return true;
      }
      if (
        url.pathname === "/api/quiz-attempts/" &&
        route.request().method() === "POST"
      ) {
        starts++;
        expect(route.request().postDataJSON()).toEqual({
          exam_type: "mock",
          scope_type: "submodule",
          scope_id: "hand",
          is_timed: false,
          configuration: {
            mcq_count: starts === 1 ? 3 : 2,
            theory_count: 1,
            difficulty: "medium",
            question_source: "hierarchy",
          },
        });
        if (starts === 1)
          await route.fulfill({
            status: 400,
            json: {
              code: "insufficient_questions",
              available: { mcq: "2", theory: "1" },
              error: "Only 2 MCQs and 1 written question remain.",
            },
          });
        else await route.fulfill({ json: { id: "scoped-mock" } });
        return true;
      }
      if (url.pathname === "/api/quiz-attempts/scoped-mock/") {
        await route.fulfill({
          json: {
            id: "scoped-mock",
            exam_type: "mock",
            status: "in_progress",
            is_timed: false,
            questions: [
              {
                id: "mock-q",
                question_type: "mcq",
                question_text: "Saved scoped question",
                difficulty: "medium",
                option_a: "First",
                option_b: "Second",
                option_c: "Third",
                option_d: "Fourth",
              },
            ],
            responses: [],
          },
        });
        return true;
      }
    },
    { ...profile, class_role: "class_head", class_head_verified: true },
  );
  // Compile the local development attempt route before timing the user navigation.
  await page.request.get("/quiz/attempt/scoped-mock");
  await page.goto("/quiz/mock");
  await page
    .getByRole("combobox", { name: "Course", exact: true })
    .selectOption("anatomy");
  await expect(page.getByRole("status")).toContainText("3 MCQs and 1 written");
  await page
    .getByRole("combobox", { name: "Exam scope", exact: true })
    .selectOption("module");
  await page
    .getByRole("combobox", { name: "Module", exact: true })
    .selectOption("upper");
  await expect.poll(() => requested).toContain("module:upper");
  await page
    .getByRole("combobox", { name: "Exam scope", exact: true })
    .selectOption("submodule");
  await page
    .getByRole("combobox", { name: "Submodule", exact: true })
    .selectOption("hand");
  await expect(
    page.getByRole("button", { name: "Start mock exam", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Use available questions", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Timed exam", exact: true })
    .uncheck();
  await page
    .getByRole("button", { name: "Start mock exam", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Only 2 MCQs" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start mock exam", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Use available questions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Start mock exam", exact: true })
    .click();
  await expect(page).toHaveURL(/attempt\/scoped-mock$/);
  await expect(
    page.getByText("Saved scoped question", { exact: true }),
  ).toBeVisible();
  expect(requested).toEqual([
    "course:anatomy",
    "module:upper",
    "submodule:hand",
  ]);
  expect(starts).toBe(2);
});

test("mock results show saved explanations, topic totals and fractional written marks after reload", async ({
  page,
}) => {
  test.setTimeout(120000);
  const mcq = {
    id: "mock-result-mcq",
    question_type: "mcq",
    question_text: "Which component?",
    correct_option: "B",
    option_b: "Second component",
    explanation: "The source identifies the second component.",
  };
  const theory = {
    id: "mock-result-written",
    question_type: "theory",
    question_text: "Explain its arrangement.",
    maximum_marks: 2,
    ideal_answer: "The model arrangement.",
  };
  await fixtures(page, async (route, url) => {
    if (url.pathname.endsWith("/mock-result/result/")) {
      await route.fulfill({
        json: {
          id: "mock-result",
          exam_type: "mock",
          status: "submitted",
          answers_released: true,
          mcq_score: 1,
          mcq_total: 2,
          theory_score: "1.50",
          theory_total: 1,
          overall_percentage: 62.5,
          theory_grading_pending: false,
          grading: {
            status: "completed",
            completed_questions: 1,
            total_questions: 1,
            can_retry: false,
          },
          questions: [mcq, theory],
          responses: [
            { question: mcq, selected_option: "B", is_correct: true },
            {
              question: theory,
              text_answer: "My saved arrangement.",
              ai_score: "1.50",
              ai_evaluation_status: "completed",
              ai_feedback: { feedback: "One detail was omitted." },
            },
          ],
          topic_breakdown: [
            {
              topic_name: "Hand anatomy",
              correct: 1,
              total: 2,
              percentage: 50,
            },
          ],
          analysis_data: { total_maximum_marks: 4, theory_maximum_marks: 2 },
        },
      });
      return true;
    }
    if (url.pathname.endsWith("/mock-result/missed/")) {
      await route.fulfill({ json: { missed_questions: [], total_missed: 0 } });
      return true;
    }
  });
  await page.goto("/quiz/attempt/mock-result/results");
  await expect(
    page.getByText("Explanation: The source identifies the second component.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText("Hand anatomy", { exact: true })).toBeVisible();
  await expect(page.getByText("1/2 (50%)", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Overall mark: 2.5 / 4", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Written mark: 1.50 / 2", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("My saved arrangement.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Feedback: One detail was omitted.", { exact: true }),
  ).toBeVisible();
});

test("deck practice shows shortages and sends only the chosen deck and difficulty", async ({
  page,
}) => {
  let starts = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/practice-options/") {
      expect(url.searchParams.get("slide")).toBe("practice-deck");
      await route.fulfill({
        json: {
          slide: "practice-deck",
          title: "Saved anatomy deck",
          scope_label: "Year 1 · Anatomy · Upper limb · Hand · Bones · Saved anatomy deck",
          maximum: 20,
          available: { easy: 5, medium: 5, hard: 2 },
        },
      });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/") {
      starts++;
      expect(route.request().postDataJSON()).toMatchObject({
        slide: "practice-deck",
        subject: subject.id, block: block.id, topic: topic.id, class_group: 1,
        exam_type: "practice",
        configuration: { mcq_count: 2, theory_count: 0, difficulty: "hard" },
      });
      // Simulate a bank edit after availability was displayed.
      await route.fulfill({
        status: 400,
        json: {
          error: "Only 1 hard questions are available in this deck.",
          available: 1,
          code: "insufficient_questions",
        },
      });
      return true;
    }
  });
  await page.goto("/quiz?slide=practice-deck");
  await expect(
    page.getByText("5 medium questions available in this deck."),
  ).toBeVisible();
  await page.getByRole("spinbutton", { name: "Number of questions" }).fill("6");
  await expect(
    page.getByRole("button", { name: "Start practice", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Use 5 available questions" }).click();
  await page
    .getByRole("combobox", { name: "Difficulty", exact: true })
    .selectOption("hard");
  await page.getByRole("button", { name: "Use 2 available questions" }).click();
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .click();
  await expect(
    page.getByText("1 hard question available in this deck."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start practice", exact: true }),
  ).toBeDisabled();
  expect(starts).toBe(1);
});

test("reader and study session enter saved deck practice without generating questions", async ({
  page,
}) => {
  test.setTimeout(120000);
  const providerCalls: string[] = [];
  await fixtures(page, async (route, url) => {
    if (
      route.request().method() === "POST" &&
      /generate|quiz-attempts\/$/.test(url.pathname)
    )
      providerCalls.push(url.pathname);
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Quiz", exact: true }).click();
  await page.getByRole("button", {name:"Choose practice questions"}).click()
  await expect(page.getByLabel("Number of questions")).toHaveValue("5")
  await expect(page).toHaveURL(/read\/anatomy\/reader-a/)
  expect(providerCalls).toEqual([]);
  await page.goto("/session?step=3");
  await page.getByRole("button", { name: "Start Practice Quiz" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose what to practise", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start practice", exact: true }),
  ).toBeDisabled();
  expect(providerCalls).toEqual([]);
});

test("practice answer failure is visible, reload restores saved answers and results show correct answers", async ({
  page,
}) => {
  let saves = 0;
  let selected: string | null = null;
  let submitted = false;
  const question = {
    id: "practice-q",
    question_type: "mcq",
    question_text: "Which component is described?",
    difficulty: "medium",
    option_a: "First",
    option_b: "Second",
    option_c: "Third",
    option_d: "Fourth",
  };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/practice-test/answer/") {
      saves++;
      if (saves === 1)
        await route.fulfill({
          status: 503,
          json: { error: "Answer storage temporarily unavailable." },
        });
      else {
        selected = route.request().postDataJSON().selected_option;
        await route.fulfill({ json: { status: "Answer recorded" } });
      }
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-test/submit/") {
      expect(selected).toBe("B");
      submitted = true;
      await route.fulfill({
        json: {
          id: "practice-test",
          status: "submitted",
          mcq_score: 1,
          overall_percentage: 100,
        },
      });
      return true;
    }
    if (
      [
        "/api/quiz-attempts/practice-test/",
        "/api/quiz-attempts/practice-test/result/",
      ].includes(url.pathname)
    ) {
      const q = submitted ? { ...question, correct_option: "B" } : question;
      await route.fulfill({
        json: {
          id: "practice-test",
          status: submitted ? "submitted" : "in_progress",
          exam_type: "practice",
          is_timed: false,
          questions: [q],
          responses: selected
            ? [
                {
                  question: q,
                  selected_option: selected,
                  ...(submitted ? { is_correct: true } : {}),
                },
              ]
            : [],
          flagged_questions: [],
          mcq_total: 1,
          mcq_score: submitted ? 1 : 0,
          overall_percentage: submitted ? 100 : 0,
          theory_total: 0,
        },
      });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-test/missed/") {
      await route.fulfill({ json: { missed_questions: [], total_missed: 0 } });
      return true;
    }
  });
  await page.goto("/quiz/attempt/practice-test");
  await page.getByRole("button", { name: "B. Second", exact: true }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Your last change was not saved" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "B. Second", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "B. Second", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "B. Second", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "B. Second", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByRole("button", { name: "Submit Exam", exact: true }).click();
  await expect(page).toHaveURL(/practice-test\/results/);
  await expect(
    page.getByText("Correct answer: B — Second", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Correct · Your answer: B", { exact: true }),
  ).toBeVisible();
  expect(saves).toBe(2);
});

test("written assessment answers retry, reload and clear before submission", async ({
  page,
}) => {
  let saved = "";
  let saves = 0;
  let submitted = false;
  const question = {
    id: "written-q",
    question_type: "theory",
    question_text: "Explain the arrangement.",
    difficulty: "medium",
  };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/written-test/answer/") {
      saves++;
      const value = route.request().postDataJSON().text_answer;
      expect(typeof value).toBe("string");
      if (saves === 1)
        await route.fulfill({
          status: 503,
          json: { error: "Written answer could not be saved." },
        });
      else {
        saved = value;
        await route.fulfill({ json: { status: "Answer recorded" } });
      }
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/written-test/submit/") {
      expect(saved).toBe("Final answer for submission");
      submitted = true;
      await route.fulfill({
        json: { id: "written-test", status: "submitted" },
      });
      return true;
    }
    if (
      [
        "/api/quiz-attempts/written-test/",
        "/api/quiz-attempts/written-test/result/",
      ].includes(url.pathname)
    ) {
      await route.fulfill({
        json: {
          id: "written-test",
          exam_type: "mock",
          status: submitted ? "submitted" : "in_progress",
          is_timed: false,
          questions: [question],
          responses: [{ question, text_answer: saved }],
          mcq_total: 0,
          theory_total: 1,
        },
      });
      return true;
    }
  });
  await page.goto("/quiz/attempt/written-test");
  await page
    .getByRole("textbox", { name: "Written answer" })
    .fill("First saved answer");
  await expect(
    page.getByRole("button", { name: "Retry saving written answers" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Retry saving written answers" })
    .click();
  await expect.poll(() => saved).toBe("First saved answer");
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Written answer" }),
  ).toHaveValue("First saved answer");
  await page.getByRole("textbox", { name: "Written answer" }).fill("");
  await expect.poll(() => saved).toBe("");
  await page
    .getByRole("textbox", { name: "Written answer" })
    .fill("Final answer for submission");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByRole("button", { name: "Submit Exam", exact: true }).click();
  await expect.poll(() => submitted).toBe(true);
});

test("formal assessment head saves a private paper, reloads it and publishes fixed settings", async ({
  page,
}) => {
  let paper: any = null;
  let published = false;
  await fixtures(
    page,
    async (route, url) => {
      if (!url.pathname.startsWith("/api/formal-assessments/")) return;
      const method = route.request().method();
      if (url.pathname.endsWith("/publish/")) {
        expect(route.request().postDataJSON()).toEqual({ revision: 2 });
        expect(paper).toMatchObject({
          title: "Upper limb assessment",
          mcq_count: 1,
          theory_count: 0,
          duration_minutes: 25,
        });
        expect(paper.questions[0]).toMatchObject({
          correct_option: "B",
          explanation: "The second component is correct.",
        });
        published = true;
        paper = { ...paper, published_at: "2026-10-19T12:00:00Z", revision: 3 };
        await route.fulfill({ json: paper });
        return true;
      }
      if (method === "POST" || method === "PATCH") {
        paper = {
          ...route.request().postDataJSON(),
          id: "formal-paper",
          revision: method === "POST" ? 1 : 2,
        };
        await route.fulfill({ json: paper });
        return true;
      }
      await route.fulfill({
        json:
          url.pathname === "/api/formal-assessments/"
            ? { can_manage: true, assessments: paper ? [paper] : [] }
            : paper,
      });
      return true;
    },
    { ...profile, class_role: "class_head", class_head_verified: true },
  );
  await page.goto("/quiz/assessments");
  await page
    .getByRole("button", { name: "Create assessment", exact: true })
    .click();
  await page.getByLabel("Assessment title").fill("Upper limb assessment");
  await page.getByLabel("Time limit (minutes)").fill("25");
  await page.getByRole("button", { name: "Add MCQ", exact: true }).click();
  await page
    .getByLabel("Question 1 text")
    .fill("Which component is described?");
  for (const [letter, value] of Object.entries({
    A: "First",
    B: "Second",
    C: "Third",
    D: "Fourth",
  })) {
    await page
      .getByLabel(`Question 1 option ${letter}`, { exact: true })
      .fill(value);
  }
  await page.getByLabel("Question 1 correct option").selectOption("B");
  await page
    .getByLabel("Question 1 explanation")
    .fill("The second component is correct.");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(
    page.getByText("Private draft saved.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Edit draft", exact: true }).click();
  await expect(page.getByLabel("Question 1 text")).toHaveValue(
    "Which component is described?",
  );
  await page
    .getByRole("button", {
      name: "Save and publish reviewed paper",
      exact: true,
    })
    .click();
  await expect(
    page.getByText(
      "Published. Students in your class can now start their one attempt.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByLabel("Assessment title")).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Close new entries", exact: true }),
  ).toBeVisible();
  expect(published).toBe(true);
});

test("AI assessment suggestions resume after reload, preserve edits and require review before publishing", async ({
  page,
}) => {
  test.setTimeout(120000);
  const manual = {
    question_type: "mcq",
    question_text: "Manual question to preserve",
    difficulty: "medium",
    option_a: "One",
    option_b: "Two",
    option_c: "Three",
    option_d: "Four",
    correct_option: "B",
    explanation: "Manual explanation",
    maximum_marks: 1,
  };
  const suggestion = {
    ...manual,
    question_text: "Generated source question",
    explanation: "Supported explanation",
    source_title: "Class source document",
    source_page: 3,
    source_quote: "A quotation supporting the generated answer.",
  };
  let paper: any = {
    id: "ai-paper",
    title: "AI assisted class paper",
    revision: 1,
    duration_minutes: 30,
    mcq_count: 2,
    theory_count: 0,
    questions: [manual],
    generation: null,
    has_ai_questions: false,
  };
  let retry = false;
  let published = false;
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/slides/") {
        await route.fulfill({
          json: url.searchParams.has("page")
            ? {
                results: [
                  { id: "class-source", title: "Class source document" },
                ],
                next: null,
              }
            : { results: [], next: "/api/slides/?page=2" },
        });
        return true;
      }
      if (!url.pathname.startsWith("/api/formal-assessments/")) return;
      const method = route.request().method();
      if (url.pathname.endsWith("/generation/")) {
        if (method === "GET") {
          paper.generation = {
            ...paper.generation,
            status: retry ? "completed" : "failed",
            generated: retry ? 1 : 0,
            questions: retry ? [suggestion] : [],
          };
          await route.fulfill({ json: paper.generation });
          return true;
        }
        const body = route.request().postDataJSON();
        expect(body.revision).toBe(paper.revision);
        if (body.operation === "generate") {
          expect(body.source_ids).toEqual(["class-source"]);
          paper.generation = {
            id: 17,
            base_revision: paper.revision,
            status: "pending",
            generated: 0,
            target: 1,
            questions: [],
            error_code: "",
          };
        } else if (body.operation === "retry") {
          retry = true;
          paper.generation.status = "pending";
        } else if (body.operation === "apply") {
          paper = {
            ...paper,
            revision: paper.revision + 1,
            has_ai_questions: true,
            questions: [manual, suggestion],
            generation: { ...paper.generation, status: "applied" },
          };
        } else throw new Error("Unexpected drafting operation");
        await route.fulfill({ json: paper });
        return true;
      }
      if (url.pathname.endsWith("/publish/")) {
        expect(route.request().postDataJSON()).toEqual({
          revision: paper.revision,
          review_confirmed: true,
        });
        expect(paper.questions[0]).toEqual(manual);
        published = true;
        paper.published_at = "2026-10-20T12:00:00Z";
        await route.fulfill({ json: paper });
        return true;
      }
      if (method === "PATCH") {
        paper = {
          ...paper,
          ...route.request().postDataJSON(),
          revision: paper.revision + 1,
        };
      }
      await route.fulfill({
        json:
          url.pathname === "/api/formal-assessments/"
            ? { can_manage: true, assessments: [paper] }
            : paper,
      });
      return true;
    },
    { ...profile, class_role: "class_head", class_head_verified: true },
  );
  await page.goto("/quiz/assessments");
  await page.getByRole("button", { name: "Edit draft", exact: true }).click();
  await page.getByLabel("Class source document", { exact: true }).check();
  await page
    .getByRole("button", {
      name: "Save draft and generate suggestions",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("0 of 1 suggestions saved", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Edit draft", exact: true }).click();
  await page
    .getByRole("button", { name: "Retry generation", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Add reviewed suggestions to draft",
      exact: true,
    }),
  ).toBeEnabled();
  await page
    .getByText("Suggestion 1: Generated source question", { exact: true })
    .click();
  await expect(
    page.getByText("Source: Class source document, page 3", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(suggestion.source_quote, { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Assessment title", { exact: true })
    .fill("Unsaved title");
  await expect(
    page.getByRole("button", {
      name: "Add reviewed suggestions to draft",
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByLabel("Assessment title", { exact: true })
    .fill("AI assisted class paper");
  await page
    .getByRole("button", {
      name: "Add reviewed suggestions to draft",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Question 1 text", exact: true }),
  ).toHaveValue(manual.question_text);
  await expect(
    page.getByRole("textbox", { name: "Question 2 text", exact: true }),
  ).toHaveValue(suggestion.question_text);
  const publish = page.getByRole("button", {
    name: "Save and publish reviewed paper",
    exact: true,
  });
  const review = page.getByRole("checkbox", {
    name: "I have reviewed every generated question",
    exact: false,
  });
  await expect(publish).toBeDisabled();
  await review.check();
  await page
    .getByRole("textbox", { name: "Question 2 explanation", exact: true })
    .fill("Reviewed explanation");
  await expect(review).not.toBeChecked();
  await expect(publish).toBeDisabled();
  await review.check();
  await publish.click();
  await expect(
    page.getByText(
      "Published. Students in your class can now start their one attempt.",
      { exact: true },
    ),
  ).toBeVisible();
  expect(published).toBe(true);
});

test("formal assessment student resumes one attempt and sees pending written grading without answer keys", async ({
  page,
}) => {
  let submitted = false;
  let starts = 0;
  const question = {
    id: "formal-question",
    question_type: "theory",
    question_text: "Explain the arrangement.",
    difficulty: "medium",
  };
  const attempt = () => ({
    id: "formal-attempt",
    assessment: "formal-paper",
    exam_type: "formal",
    status: submitted ? "submitted" : "in_progress",
    questions: [question],
    responses: [{ question, text_answer: "My saved written response" }],
    mcq_total: 0,
    theory_total: 1,
    is_timed: true,
    duration_minutes: 25,
    time_remaining_seconds: submitted ? 0 : 1200,
    theory_grading_pending: submitted,
    answers_released: false,
  });
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/formal-assessments/") {
      await route.fulfill({
        json: {
          can_manage: false,
          assessments: [
            {
              id: "formal-paper",
              title: "Class paper",
              duration_minutes: 25,
              mcq_count: 0,
              theory_count: 1,
              published_at: "2026-10-19T12:00:00Z",
              attempt: {
                id: "formal-attempt",
                status: submitted ? "submitted" : "in_progress",
              },
            },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/formal-assessments/formal-paper/start/") {
      starts++;
      expect(route.request().postDataJSON()).toEqual({});
      await route.fulfill({ json: attempt() });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/formal-attempt/submit/") {
      submitted = true;
      await route.fulfill({ json: attempt() });
      return true;
    }
    if (
      [
        "/api/quiz-attempts/formal-attempt/",
        "/api/quiz-attempts/formal-attempt/result/",
      ].includes(url.pathname)
    ) {
      await route.fulfill({ json: attempt() });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/formal-attempt/missed/") {
      await route.fulfill({
        json: {
          missed_questions: [],
          total_missed: null,
          answers_released: false,
        },
      });
      return true;
    }
  });
  await page.goto("/quiz/assessments");
  await expect(
    page.getByRole("button", { name: "Create assessment", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Resume attempt", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Written answer" }),
  ).toHaveValue("My saved written response");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByRole("button", { name: "Submit Exam", exact: true }).click();
  await expect(page).toHaveURL(/formal-attempt\/results/);
  await expect(
    page.getByText("Written grading is pending", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Answer keys will be available after your class head closes entries and releases them.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText("My saved written response", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Certificate eligible", { exact: true }),
  ).toHaveCount(0);
  await page.goto("/quiz/assessments");
  await page.getByRole("button", { name: "View result", exact: true }).click();
  await expect(page).toHaveURL(/formal-attempt\/results/);
  expect(starts).toBe(2);
});

test("saved assessment grading retries without losing answers and shows fractional final marks after refresh", async ({
  page,
}) => {
  let state = "failed";
  let retries = 0;
  let released = false;
  const questions = [
    {
      id: "grade-mcq",
      question_type: "mcq",
      question_text: "Choose the component.",
      maximum_marks: 1,
      difficulty: "medium",
      option_a: "First",
      option_b: "Second",
      option_c: "Third",
      option_d: "Fourth",
    },
    {
      id: "grade-written",
      question_type: "theory",
      question_text: "Describe the arrangement.",
      maximum_marks: 2,
      difficulty: "medium",
    },
    {
      id: "grade-blank",
      question_type: "theory",
      question_text: "Explain the function.",
      maximum_marks: 2,
      difficulty: "medium",
    },
  ];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/graded-formal/retry-grading/") {
      retries++;
      if (retries === 1)
        await route.fulfill({
          status: 503,
          json: { error: "Grading queue unavailable. Retry shortly." },
        });
      else {
        state = "pending";
        await route.fulfill({
          status: 202,
          json: { grading: { status: state } },
        });
      }
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/graded-formal/result/") {
      const completed = state === "completed";
      await route.fulfill({
        json: {
          id: "graded-formal",
          assessment: "class-paper",
          exam_type: "formal",
          status: "submitted",
          answers_released: released,
          theory_grading_pending: !completed,
          mcq_score: 1,
          mcq_total: 1,
          theory_total: 2,
          theory_score: completed ? "1.50" : "0.00",
          overall_percentage: completed ? 50 : 100,
          analysis_data: {
            theory_maximum_marks: 4,
            ...(completed ? { total_maximum_marks: 5 } : {}),
          },
          feedback: released
            ? {
                note: "Observed responses do not establish the cause of a mistake.",
                mcq: { correct: 1, incorrect: 0, unanswered: 0 },
                difficulty_breakdown: [
                  {
                    difficulty: "medium",
                    correct: 1,
                    incorrect: 0,
                    unanswered: 0,
                    total: 1,
                    sufficient_evidence: false,
                  },
                ],
                questions_to_review: [
                  {
                    question_id: "grade-written",
                    question_number: 2,
                    question_text: "Describe the arrangement.",
                    outcome: "graded",
                    next_step: "Revise the missing arrangement detail.",
                    criteria_to_review: [
                      {
                        criterion: "Arrangement",
                        marks_allocated: 2,
                        marks_awarded: 1.5,
                        feedback: "One detail is missing.",
                      },
                    ],
                  },
                ],
              }
            : null,
          grading: {
            status: state,
            can_retry: state === "failed",
            completed_questions: completed ? 2 : 1,
            total_questions: 2,
          },
          questions: questions.map((q) => ({
            ...q,
            ...(released && q.question_type === "mcq"
              ? { correct_option: "B" }
              : {}),
          })),
          responses: [
            { question: questions[0], selected_option: "B", is_correct: true },
            {
              question: questions[1],
              text_answer: "My persisted explanation.",
              ai_score: completed ? "1.50" : null,
              ai_evaluation_status: completed ? "completed" : "failed",
              ai_feedback: { feedback: "Reference-based feedback." },
              ai_rubric_breakdown: [
                {
                  criterion: "Arrangement",
                  marks_allocated: 2,
                  marks_awarded: 1.5,
                  feedback: "One detail is missing.",
                },
              ],
            },
            {
              question: questions[2],
              text_answer: "",
              ai_score: "0.00",
              ai_evaluation_status: "completed",
            },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/graded-formal/missed/") {
      await route.fulfill({
        json: { missed_questions: [], total_missed: released ? 0 : null },
      });
      return true;
    }
  });
  await page.goto("/quiz/attempt/graded-formal/results");
  await expect(
    page.getByText(
      "Grading could not finish. Your answers and completed marks are saved.",
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Retry grading", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Grading queue unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByText("My persisted explanation.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Retry grading", exact: true })
    .click();
  await expect(
    page.getByText("Your written answers are queued for grading.", {
      exact: true,
    }),
  ).toBeVisible();
  state = "completed";
  await page
    .getByRole("button", { name: "Refresh result", exact: true })
    .click();
  await expect(
    page.getByText("Written grading complete.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Overall mark: 2.5 / 5", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Written mark: 1.50 / 2", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Written mark: 0.00 / 2", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Feedback: Reference-based feedback.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Study guidance from this paper", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Retry grading", exact: true }),
  ).toHaveCount(0);
  released = true;
  await page
    .getByRole("button", { name: "Refresh result", exact: true })
    .click();
  await expect(
    page.getByText("Feedback: Reference-based feedback.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Arrangement: 1.5 / 2", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Study guidance from this paper", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Revise the missing arrangement detail.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/too few questions to infer a pattern/),
  ).toBeVisible();
  expect(retries).toBe(2);
});

test("assessment history opens preserved legacy responses without offering resume or verified marks", async ({
  page,
}) => {
  test.setTimeout(120000);
  let writes = 0;
  const record = {
    id: "old-record",
    exam_type: "formal",
    status: "in_progress",
    historical_read_only: true,
    history_notice:
      "The original question versions were not saved. This record is read-only.",
    recorded_result: null,
    questions: [],
    responses: [{ text_answer: "My saved historical answer" }],
    question_ids: [],
    flagged_questions: [],
    is_timed: false,
    time_remaining_seconds: null,
  };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/") {
      await route.fulfill({ json: { results: [record], next: null } });
      return true;
    }
    if (url.pathname.startsWith("/api/quiz-attempts/old-record/")) {
      if (route.request().method() !== "GET") writes++;
      await route.fulfill({
        json: url.pathname.endsWith("/missed/")
          ? { missed_questions: [] }
          : record,
      });
      return true;
    }
  });
  await page.request.get("/quiz/attempt/old-record/results");
  await page.goto("/quiz/history");
  await expect(
    page.getByText("Historical record — unverified", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "View historical record", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Historical assessment record" }),
  ).toBeVisible();
  await expect(
    page.getByText("My saved historical answer", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("This attempt was never submitted.", { exact: true }),
  ).toBeVisible();
  await page.goto("/quiz/attempt/old-record");
  await expect(page).toHaveURL(/old-record\/results$/);
  await expect(
    page.getByRole("button", { name: "Submit Exam", exact: true }),
  ).toHaveCount(0);
  expect(writes).toBe(0);
});

test("analytics shows study-only evidence and ignores stale period responses", async ({
  page,
}) => {
  test.setTimeout(120000);
  let releaseOld: (() => void) | undefined;
  let oldRequested = false;
  const report = (days: number) => ({
    window_days: days,
    is_premium: false,
    include_detail: false,
    overview: {
      has_data: true,
      attempted: 0,
      correct: 0,
      incorrect: 0,
      accuracy: null,
      sessions: 2,
      study_minutes: days,
    },
    improvement: {
      direction: "insufficient_data",
      earlier_accuracy: null,
      recent_accuracy: null,
      change: null,
      note: "More scored items are needed.",
    },
    consistency: {
      active_days: 1,
      window_days: days,
      current_streak: 1,
      longest_streak: 1,
      active_rate: 1 / days,
      total_minutes: days,
      average_minutes_per_active_day: days,
    },
    daily_activity: [{ date: "2026-10-20", minutes: days, sessions: 2 }],
    by_assessment: [],
    practice: {},
    evidence: {
      note: `Evidence for ${days} days includes today's study.`,
      historical_assessments_excluded: 1,
      assessments_awaiting_written_grades: 0,
    },
  });
  await fixtures(page, async (route, url) => {
    if (url.pathname !== "/api/learning/analytics/") return;
    const days = Number(url.searchParams.get("days"));
    if (days === 30) {
      oldRequested = true;
      await new Promise<void>((resolve) => {
        releaseOld = resolve;
      });
    }
    await route.fulfill({ json: report(days) });
    return true;
  });
  await page.goto("/analytics");
  await expect(
    page.getByText("Evidence for 7 days includes today's study.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "30 days", exact: true }).click();
  await expect.poll(() => oldRequested).toBe(true);
  await page.getByRole("button", { name: "90 days", exact: true }).click();
  await expect(
    page.getByText("Evidence for 90 days includes today's study.", {
      exact: true,
    }),
  ).toBeVisible();
  const oldResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/learning/analytics/") &&
      response.url().includes("days=30"),
  );
  releaseOld?.();
  await oldResponse;
  await expect(
    page.getByText("Evidence for 90 days includes today's study.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Not enough activity yet", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText(
      "1 historical assessments excluded; 0 assessments awaiting written grades.",
      { exact: true },
    ),
  ).toBeVisible();
});

for (const premium of [false, true]) {
  test(`question bank coverage remains visible without activity for ${premium ? "premium" : "free"} students`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    await fixtures(
      page,
      async (route, url) => {
        if (url.pathname !== "/api/learning/analytics/") return;
        await route.fulfill({
          json: {
            window_days: 30,
            is_premium: premium,
            include_detail: premium,
            overview: {
              has_data: false,
              attempted: 0,
              correct: 0,
              accuracy: null,
              sessions: 0,
              study_minutes: 0,
            },
            improvement: {
              direction: "insufficient_data",
              note: "More evidence is needed.",
            },
            consistency: {
              active_days: 0,
              window_days: 30,
              current_streak: 0,
              active_rate: 0,
              average_minutes_per_active_day: 0,
            },
            daily_activity: [],
            by_assessment: [],
            practice: {},
            question_bank: {
              total: 10,
              seen: 2,
              unseen: 8,
              answered: 1,
              missed: 1,
              percent_seen: 20,
            },
            ...(premium
              ? { topics: { tracked_nodes: 0, weakest: [], strongest: [] } }
              : {}),
          },
        });
        return true;
      },
      { ...profile, is_premium: premium },
    );
    await page.goto("/analytics");
    await expect(
      page.getByText("Not enough activity yet", { exact: true }),
    ).toBeVisible();
    const bank = page.getByRole("region", { name: "Question bank coverage" });
    await expect(bank).toContainText("2 of 10 seen");
    await expect(bank).toContainText("20% seen");
    await expect(bank).toContainText("all-time");
  });
}

test("class analytics retries and uses the actual roster names, points and streaks", async ({
  page,
}) => {
  test.setTimeout(120000);
  let failed = true;
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname !== "/auth/class/members/") return;
      if (failed) {
        failed = false;
        await route.fulfill({ status: 503, json: {} });
        return true;
      }
      await route.fulfill({
        json: [
          {
            id: 1,
            user: {
              id: 10,
              first_name: "Ada",
              last_name: "Okafor",
              username: "ada",
            },
            total_points: 20,
            streak_days: 4,
          },
          {
            id: 2,
            user: { id: 11, first_name: "", last_name: "", username: "sam" },
            total_points: 60,
            streak_days: 2,
          },
        ],
      });
      return true;
    },
    { ...profile, class_role: "class_head", class_head_verified: true },
  );
  await page.goto("/class/analytics");
  await expect(
    page.getByText("Could not load class analytics. Please try again."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page.getByText("Average Points", { exact: true }).locator(".."),
  ).toContainText("40");
  await expect(
    page.getByText("Average Streak", { exact: true }).locator(".."),
  ).toContainText("3 days");
  const leaders = page
    .getByRole("heading", { name: "Top members by points" })
    .locator("..");
  await expect(leaders).toContainText("Ada Okafor");
  await expect(leaders).toContainText("sam");
  await expect(
    leaders.getByText("sam", { exact: true }).locator(".."),
  ).toContainText("60 points");
});

test("header streak refreshes after activity and ignores a superseded response", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  let calls = 0;
  let held: Route | undefined;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/stats/me/") {
      calls++;
      if (calls === 2) {
        held = route;
        return true;
      }
      await route.fulfill({ json: { current_streak: calls >= 3 ? 4 : 1 } });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("link", { name: "Current streak", exact: true }),
  ).toHaveText("1");
  // A saved page is a real API mutation and triggers the shared refresh hook.
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  await expect.poll(() => Boolean(held)).toBe(true);
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  await expect(
    page.getByRole("link", { name: "Current streak", exact: true }),
  ).toHaveText("4");
  await held?.fulfill({ json: { current_streak: 99 } }).catch(() => {});
  await expect(
    page.getByRole("link", { name: "Current streak", exact: true }),
  ).toHaveText("4");
});

test("upload validation leaves the form usable and a failed upload can be retried", async ({
  page,
}) => {
  test.setTimeout(120000);
  let uploads = 0;
  const requestIds: string[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/upload_and_process/") {
      uploads++;
      expect(route.request().headers()["content-type"]).toContain(
        "multipart/form-data; boundary=",
      );
      expect(route.request().postData()).not.toContain('name="topic"');
      expect(route.request().postData()).toContain(
        'name="title"\r\n\r\nlecture',
      );
      const requestId = route
        .request()
        .postData()
        ?.match(/name="request_id"\r\n\r\n([^\r]+)/)?.[1];
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
      requestIds.push(requestId!);
      await route.fulfill(
        uploads === 1
          ? {
              status: 502,
              json: { error: "File storage is unavailable. Please try again." },
            }
          : { status: 201, json: { id: "saved-slide", page_count: 0 } },
      );
      return true;
    }
  });
  await page.goto("/courses/anatomy/upper/hand/opaque-topic-42");
  await page
    .getByRole("button", { name: "Upload to class", exact: true })
    .click();
  await page.getByRole("button", { name: "Slides", exact: true }).click();
  await page.getByRole("button", { name: "Anatomy", exact: true }).click();
  await page.getByRole("button", { name: "Upper limb", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bones", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Hand", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bones", exact: true }),
  ).toHaveCount(0);
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({
    name: "bad.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("MZ"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "Choose a PDF" }),
  ).toBeVisible();
  await expect(file).toBeAttached();
  await file.setInputFiles({
    name: "lecture.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\nsource"),
  });
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('form [role="alert"]')).toContainText(
    "File storage is unavailable",
  );
  await expect(page.locator("#slide-title")).toHaveValue("lecture");
  await expect(page.locator('form button[type="submit"]')).toBeEnabled();
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator("#slide-title")).toHaveCount(0);
  expect(uploads).toBe(2);
  expect(requestIds[0]).toBe(requestIds[1]);
});

test("upload progress refreshes expired login, shows page counts and survives automatic retry on mobile", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  let polls = 0,
    refreshes = 0;
  let phase = "rendering";
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/upload_and_process/") {
      await route.fulfill({
        status: 201,
        json: { id: "saved-slide", page_count: 0 },
      });
      return true;
    }
    if (url.pathname === "/auth/token/refresh/") {
      refreshes++;
      await route.fulfill({ json: { access: "refreshed-upload-access" } });
      return true;
    }
    if (url.pathname === "/api/slides/saved-slide/status/") {
      polls++;
      if (polls === 1)
        await route.fulfill({ status: 401, json: { detail: "Token expired" } });
      else {
        expect(route.request().headers().authorization).toBe(
          "Bearer refreshed-upload-access",
        );
        await route.fulfill({
          json:
            phase === "rendering"
              ? {
                  status: "converting_to_jpg",
                  reading_ready: false,
                  progress: { phase: "rendering", completed: 4, total: 16 },
                }
              : phase === "retry"
                ? {
                    status: "failed",
                    next_attempt_at: new Date(Date.now() + 60000).toISOString(),
                    attempts: 1,
                  }
                : { status: "indexing", reading_ready: true },
        });
      }
      return true;
    }
  });
  await page.goto("/courses/anatomy/upper/hand/opaque-topic-42");
  await page.waitForLoadState("domcontentloaded");
  await expect(
    page.getByRole("button", { name: "Upload to class", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await page
    .getByRole("button", { name: "Upload to class", exact: true })
    .click();
  await page.getByRole("button", { name: "Slides", exact: true }).click();
  await page.getByRole("button", { name: "Anatomy", exact: true }).click();
  await page.getByRole("button", { name: "Upper limb", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "lecture.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([
      Buffer.from("%PDF-1.7\n"),
      Buffer.alloc(2 * 1024 * 1024, 32),
    ]),
  });
  await page.locator('form button[type="submit"]').click();
  const progress = page.getByRole("region", { name: "Upload progress" });
  await expect(progress).toContainText("Rendering pages 4 of 16");
  expect(refreshes).toBe(1);
  phase = "retry";
  await expect(progress).toContainText("Automatic retry scheduled");
  phase = "ready";
  await expect(progress).toContainText(
    "Ready to read. AI study tools prepare separately.",
  );
  await expect(
    progress.getByRole("link", { name: "Open document" }),
  ).toHaveAttribute("href", "/read/upper/saved-slide");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("standalone upload preserves its request after response loss and creates a new intent for edits", async ({
  page,
}) => {
  test.setTimeout(120000);
  const requestIds: string[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/" && route.request().method() === "POST") {
      expect(route.request().headers()["content-type"]).toContain(
        "multipart/form-data; boundary=",
      );
      const requestId = route
        .request()
        .postData()
        ?.match(/name="request_id"\r\n\r\n([^\r]+)/)?.[1];
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
      requestIds.push(requestId!);
      await route.fulfill({
        status: 502,
        json: { detail: "Response lost. Try again." },
      });
      return true;
    }
  });
  await page.goto("/decks");
  await expect(
    page.getByText("PDF, PPTX, PPT, DOCX • Max 100 MB", { exact: true }),
  ).toBeVisible();
  const file = page.locator('input[type="file"]:not([aria-label="Personal document"])');
  await file.setInputFiles({
    name: "empty.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(0),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "The file is empty" }),
  ).toBeVisible();
  await file.setInputFiles({
    name: "lecture.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\nsource"),
  });
  const button = page.getByRole("button", {
    name: "Upload Document",
    exact: true,
  });
  await button.click();
  await expect.poll(() => requestIds.length).toBe(1);
  await expect(button).toBeEnabled();
  await button.click();
  await expect.poll(() => requestIds.length).toBe(2);
  await expect(button).toBeEnabled();
  await page.getByPlaceholder("e.g., Anatomy Lecture 01").fill("Changed title");
  await button.click();
  await expect.poll(() => requestIds.length).toBe(3);
  await expect(button).toBeEnabled();
  await expect(
    page.getByRole("alert").filter({ hasText: "Response lost. Try again." }),
  ).toBeVisible();
  expect(requestIds[0]).toBe(requestIds[1]);
  expect(requestIds[2]).not.toBe(requestIds[1]);
});

test("students can add personal documents but cannot upload to the class", async ({ page }) => {
  await fixtures(page, undefined, { ...profile, class_role: "student" });
  await page.goto("/decks");
  await expect(
    page.getByRole("heading", { name: "Documents", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Upload Document", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Personal document", {exact:true})).toBeEnabled();
  await expect(page.locator('input[type="file"]')).toHaveCount(1);
});

test("topic navigation filters slides and materials to the selected branch", async ({
  page,
}) => {
  const queries: URL[] = [];
  await fixtures(page, async (route, url) => {
    if (["/api/slides/", "/api/materials/"].includes(url.pathname)) {
      queries.push(url);
      await route.fulfill({ json: [] });
      return true;
    }
  });
  await page.goto("/courses/anatomy/upper/hand/opaque-topic-42");
  await expect(
    page.getByRole("heading", { name: "Bones", exact: true }),
  ).toBeVisible();
  expect(queries.length).toBeGreaterThanOrEqual(2);
  for (const url of queries) {
    expect(url.searchParams.get("subject")).toBe("anatomy");
    expect(url.searchParams.get("block")).toBe("upper");
    expect(url.searchParams.get("sub_block")).toBe("hand");
    expect(url.searchParams.get("topic")).toBe("opaque-topic-42");
  }
});

test("an API outage is displayed as an error with retry instead of an empty topic", async ({
  page,
}) => {
  let outage = true;
  let documentNavigations = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest()) documentNavigations++;
  });
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/" && outage) {
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
  });
  await page.goto("/courses/anatomy/upper/hand/opaque-topic-42");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not load these materials" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No materials available" }),
  ).toHaveCount(0);
  outage = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No materials available" }),
  ).toBeVisible();
  expect(documentNavigations).toBe(1);
});

test("a three-segment sub-block course path opens materials and exposes slide text retry", async ({
  page,
}) => {
  let retries = 0;
  await fixtures(page, async (route, url) => {
    if (
      url.pathname === "/api/slides/" &&
      url.searchParams.get("sub_block") === "hand"
    ) {
      await route.fulfill({
        json: [
          {
            id: "reader-a",
            title: "Scanned lecture",
            class_group: 1,
            subject: "anatomy",
            block: "upper",
            sub_block: "hand",
            topic: null,
            file_type: "pdf",
            page_count: 1,
          },
        ],
      });
      return true;
    }
    if (url.pathname === "/api/materials/") {
      await route.fulfill({ json: [] });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({
        json: {
          total_pages: 1,
          can_reprocess: true,
          // Without an index status the legacy API queues preparation automatically.
          ai_index: { status: "failed" },
          text_extraction: { status: "failed", missing_pages: [1] },
          pages: [
            { page_number: 1, image_url: readerImage, width: 400, height: 300 },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/reprocess/") {
      retries++;
      await route.fulfill({ json: { task_id: "isolated-task" } });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/courses/anatomy/upper/hand");
  await expect(
    page.getByRole("heading", { name: "Hand", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Practise this file.*Scanned lecture/ })).toHaveAttribute("href", "/quiz?slide=reader-a");
  await page.getByRole("link", { name: /Scanned lecture.*Read/ }).click();
  const notice = page.getByRole("status", { name: "Document text status" });
  await expect(notice).toContainText("pages 1");
  await notice
    .getByRole("button", { name: "Retry AI preparation", exact: true })
    .click();
  await expect(notice).toContainText("Processing queued");
  expect(retries).toBe(1);
});

test("a direct topic path at the third course segment is resolved as a topic", async ({
  page,
}) => {
  const queries: URL[] = [];
  await fixtures(page, async (route, url) => {
    if (["/api/slides/", "/api/materials/"].includes(url.pathname)) {
      queries.push(url);
      await route.fulfill({ json: [] });
      return true;
    }
  });
  await page.goto("/courses/anatomy/upper/opaque-topic-42");
  await expect(
    page.getByRole("heading", { name: "Bones", exact: true }),
  ).toBeVisible();
  expect(new Set(queries.map((url) => url.pathname))).toEqual(
    new Set(["/api/slides/", "/api/materials/"]),
  );
  for (const url of queries) {
    expect(url.searchParams.get("sub_block")).toBeNull();
    expect(url.searchParams.get("topic")).toBe("opaque-topic-42");
  }
});

test("a topic with an opaque ID resolves its real parent instead of guessing from its name", async ({
  page,
}) => {
  const blockRequests: string[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname.startsWith("/api/blocks/"))
      blockRequests.push(url.pathname);
  });
  await page.goto("/courses/opaque-topic-42");
  await expect(
    page.getByRole("heading", { name: "Bones", exact: true }),
  ).toBeVisible();
  expect(blockRequests).toContain("/api/blocks/upper/");
  expect(blockRequests).not.toContain("/api/blocks/opaque-topic/");
});

test("a reader renews private page links on return without losing the current page", async ({
  page,
}) => {
  let pagesRequests = 0;
  const image =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYzQAAAAASUVORK5CYII=";
  const pages = [1, 2].map((n) => ({
    id: n,
    slide_number: n,
    image_url: image,
    width: 1,
    height: 1,
  }));
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/private-deck/") {
      await route.fulfill({
        json: {
          id: "private-deck",
          title: "Private deck",
          file_type: "pdf",
          processing_status: "completed",
          pages,
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/private-deck/pages/") {
      pagesRequests++;
      await route.fulfill({ json: pages });
      return true;
    }
  });
  await page.goto("/decks/private-deck");
  await expect(page.getByAltText("Page 1")).toBeVisible();
  await page.getByTitle("Next page", { exact: true }).click();
  await expect(page.getByAltText("Page 2")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => pagesRequests).toBeGreaterThan(0);
  await expect(page.getByAltText("Page 2")).toBeVisible();
});

test("a renewed class denial clears a previously opened deck", async ({
  page,
}) => {
  const image =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYzQAAAAASUVORK5CYII=";
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/private-deck/") {
      await route.fulfill({
        json: {
          id: "private-deck",
          title: "Private deck",
          file_type: "pdf",
          processing_status: "completed",
          pages: [
            { id: 1, slide_number: 1, image_url: image, width: 1, height: 1 },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/private-deck/pages/") {
      await route.fulfill({ status: 404, json: { detail: "Not found" } });
      return true;
    }
  });
  await page.goto("/decks/private-deck");
  await expect(page.getByAltText("Page 1")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByText("This document is no longer available to your class."),
  ).toBeVisible();
  await expect(page.getByAltText("Page 1")).toHaveCount(0);
});

test("a processing deck stops its loading state when class access is revoked", async ({
  page,
}) => {
  let denied = false;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/processing-deck/") {
      await route.fulfill(
        denied
          ? { status: 404, json: {} }
          : {
              json: {
                id: "processing-deck",
                title: "Processing deck",
                file_type: "pdf",
                file_size: 1024,
                processing_status: "processing",
                pages: [],
              },
            },
      );
      return true;
    }
  });
  await page.goto("/decks/processing-deck");
  await expect(page.getByText("Preparing your document")).toBeVisible();
  denied = true;
  await expect(
    page.getByText("This document is no longer available to your class."),
  ).toBeVisible();
  await expect(page.getByText("Preparing your document")).toHaveCount(0);
});

test("reading a saved page does not wait for suggested videos", async ({
  page,
}) => {
  let releaseVideos!: () => void;
  const waiting = new Promise<void>((resolve) => {
    releaseVideos = resolve;
  });
  const image =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYzQAAAAASUVORK5CYII=";
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reading-slide/") {
      await route.fulfill({
        json: {
          id: "reading-slide",
          title: "Readable deck",
          class_group: 1,
          subject: "anatomy",
          block: "upper",
          file_type: "pdf",
          page_count: 1,
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reading-slide/content/") {
      await route.fulfill({
        json: {
          slide_id: "reading-slide",
          total_pages: 1,
          pages: [
            {
              page_number: 1,
              image_url: image,
              width: 1,
              height: 1,
              text_blocks: [],
            },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reading-slide/suggest-videos/") {
      await waiting;
      await route.fulfill({ json: { videos: [] } });
      return true;
    }
  });
  try {
    await page.goto("/read/anatomy/reading-slide");
    await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Loading slide...", { exact: true }),
    ).toHaveCount(0);
  } finally {
    releaseVideos();
  }
});

test("opening a material rechecks access instead of using its cached file link", async ({
  page,
}) => {
  let accessChecks = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/materials/") {
      await route.fulfill({
        json: [
          {
            id: "private-notes",
            title: "Private notes",
            class_group: 1, subject: subject.id, block: block.id, sub_block: sub.id, topic: topic.id,
            material_type: "pdf",
            file_url: "https://expired.example.test/notes.pdf",
            file_size: 100,
            created_at: "2026-10-16T09:00:00Z",
          },
        ],
      });
      return true;
    }
    if (url.pathname === "/api/materials/private-notes/") {
      accessChecks++;
      await route.fulfill({ status: 404, json: {} });
      return true;
    }
  });
  await page.goto("/courses/anatomy/upper/hand/opaque-topic-42");
  await page.getByRole("button", { name: /Private notes/ }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not open this file" }),
  ).toBeVisible();
  expect(accessChecks).toBe(1);
});

const readerImage =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYzQAAAAASUVORK5CYII=";

test("opening manual imports indexes automatically while generated content waits for a request", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  let textReady = false;
  let indexRequests = 0;
  let bankRequests = 0;
  let resourceRequests = 0;
  let cardReads = 0;
  let videoRequests = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({ json: {
        total_pages: 1, can_reprocess: false, can_prepare_ai: true,
        ai_generation_mode: "on_demand", ai_index: { status: textReady ? "complete" : "pending" },
        text_extraction: { status: textReady ? "complete" : "partial", total_pages: 1, processed_pages: textReady ? 1 : 0, missing_pages: textReady ? [] : [1] },
        pages: [{ page_number: 1, image_url: readerImage, width: 400, height: 300 }],
      } });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/status/") {
      await route.fulfill({ json: { question_bank: {
        status: bankRequests ? "pending" : "not_requested", mcq_target: 15,
        theory_target: 10, mcq_by_difficulty: {}, theory_by_difficulty: {},
      } } });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/reprocess/") {
      expect(route.request().postDataJSON()).toEqual({ index_only: true });
      indexRequests++;
      textReady = true;
      await route.fulfill({ status: 202, json: { queued: true, ai_index: { status: "pending" } } });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/generate-questions/") {
      expect(route.request().postDataJSON()).toEqual({ force: false });
      bankRequests++;
      await route.fulfill({ status: 202, json: { queued: true } });
      return true;
    }
    if (url.pathname === "/api/ai/resources/") {
      resourceRequests++;
      await route.fulfill({ json: { youtube: [], textbooks: [], mcqs: [] } });
      return true;
    }
    if (url.pathname === "/api/ai/video-suggestions/") {
      videoRequests++;
      await route.fulfill({ json: { videos: [] } });
      return true;
    }
    if (url.pathname === "/api/flashcards/") {
      cardReads++;
      await route.fulfill({ json: { count: 0, results: [] } });
      return true;
    }
    return readerResponse(route, url);
  }, { ...profile, class_role: "student" });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  const notice = page.getByRole("status", { name: "Document text status" });
  await expect(notice).toContainText("Preparing study tools");
  await expect(page.getByRole("progressbar", { name: "Pages indexed" })).toHaveAttribute("aria-valuenow", "0");
  await page.screenshot({ path: testInfo.outputPath("reader-indexing.png"), fullPage: true });
  expect(indexRequests + bankRequests + resourceRequests).toBe(0);
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Flashcards", exact: true }).click();
  await expect.poll(() => cardReads).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Generate Flashcards", exact: true })).toBeDisabled();
  expect(resourceRequests).toBe(0);
  await page.getByRole("button", { name: "Videos", exact: true }).click();
  const generate = page.getByRole("button", { name: "Generate now", exact: true });
  await expect(generate).toBeDisabled();
  expect(resourceRequests).toBe(0);
  textReady = true;
  await expect(notice).toHaveCount(0);
  await expect(generate).toBeEnabled();
  expect(resourceRequests).toBe(0);
  await generate.click();
  await expect.poll(() => resourceRequests).toBe(1);
  await expect(page.getByRole("button", { name: "Find video suggestions", exact: true })).toBeVisible();
  expect(videoRequests).toBe(0);
  await expect(page.getByRole("status", { name: "Study tools ready" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("reader-ready.png"), fullPage: true });
  expect(indexRequests).toBe(0);
  await page.getByRole("button", { name: "Prepare saved questions", exact: true }).click();
  await expect.poll(() => bankRequests).toBe(1);
});

test("extraction warning names missing pages and supports failed retry then successful refresh", async ({
  page,
}) => {
  let attempts = 0;
  let complete = false;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({
        json: {
          total_pages: 5,
          can_reprocess: true,
          ai_index: { status: complete ? "complete" : "failed" },
          text_extraction: {
            status: complete ? "complete" : "partial",
            missing_pages: complete ? [] : [2, 4],
          },
          pages: [1, 2, 3, 4, 5].map((page_number) => ({
            page_number,
            image_url: readerImage,
            width: 400,
            height: 300,
          })),
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/reprocess/") {
      attempts++;
      await route.fulfill(
        attempts === 1
          ? { status: 503, json: {} }
          : { json: { task_id: "isolated-task" } },
      );
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  const notice = page.getByRole("status", { name: "Document text status" });
  await expect(notice).toContainText("pages 2, 4");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await notice.getByRole("button", { name: "Retry AI preparation" }).click();
  await expect(notice.getByRole("alert")).toContainText("HTTP 503");
  await notice.getByRole("button", { name: "Retry AI preparation" }).click();
  await expect(notice).toContainText("Request saved");
  expect(attempts).toBe(2);
  complete = true;
  await notice
    .getByRole("button", { name: "Refresh extraction status" })
    .click();
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("extraction warning lets students read but reserves retry for authorized uploaders", async ({
  page,
}) => {
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({
        json: {
          total_pages: 1,
          can_reprocess: false,
          text_extraction: { status: "failed", missing_pages: [1] },
          pages: [
            { page_number: 1, image_url: readerImage, width: 400, height: 300 },
          ],
        },
      });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(
    page.getByRole("status", { name: "Document text status" }),
  ).toContainText("Ask the uploader or class head");
  await expect(
    page.getByRole("button", { name: "Retry AI preparation" }),
  ).toHaveCount(0);
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

test("extraction does not present a legacy unchecked cache as complete", async ({
  page,
}) => {
  await fixtures(page, readerResponse);
  await page.goto("/read/anatomy/reader-a");
  await expect(
    page.getByRole("status", { name: "Document text status" }),
  ).toContainText("has not finished reading");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

test("standalone extraction reports unreadable text while keeping the original pages visible", async ({
  page,
}) => {
  const pages = [1, 2].map((slide_number) => ({
    slide_number,
    image_url: readerImage,
    width: 400,
    height: 300,
  }));
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/extraction-deck/") {
      await route.fulfill({
        json: {
          id: "extraction-deck",
          title: "Scanned document",
          file_type: "pdf",
          processing_status: "completed",
          pages,
          text_extraction: { status: "partial", missing_pages: [2] },
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/extraction-deck/pages/") {
      await route.fulfill({ json: pages });
      return true;
    }
  });
  await page.goto("/decks/extraction-deck");
  await expect(
    page.getByRole("status", { name: "Document text status" }),
  ).toContainText("pages 2");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

async function readerResponse(route: Route, url: URL) {
  const match = url.pathname.match(
    /^\/api\/slides\/(reader-[ab])\/(content\/)?$/,
  );
  if (!match) return false;
  await route.fulfill({
    json: match[2]
      ? {
          total_pages: 3,
          pages: [1, 2, 3].map((page_number) => ({
            page_number,
            image_url: readerImage,
            width: 400,
            height: 300,
            text: `Page ${page_number}`,
          })),
        }
      : {
          id: match[1],
          title: `Lecture ${match[1]}`,
          class_group: 1,
          subject: "anatomy",
          file_type: "pdf",
          page_count: 3,
        },
  });
  return true;
}

test("background upload preparation waits for saved pages and opens the reader automatically", async ({
  page,
}) => {
  let ready = false;
  let checks = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/" && !ready) {
      checks++;
      await route.fulfill({
        status: 202,
        json: {
          slide_id: "reader-a",
          title: "Saved lecture",
          total_pages: 0,
          pages: [],
          processing: true,
          processing_status: "converting_to_jpg",
        },
      });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Upload saved. Preparing your slide pages..." }),
  ).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not load this document" }),
  ).toHaveCount(0);
  ready = true;
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  expect(checks).toBeGreaterThan(0);
  await expect(
    page.getByText("Upload saved. Preparing your slide pages..."),
  ).toHaveCount(0);
});

test("visual slide preparation keeps scanned pages readable and sends the selected page to chat", async ({
  page,
}) => {
  test.setTimeout(180000);
  let ready = false;
  let sent = false;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({
        json: {
          total_pages: 2,
          can_reprocess: true,
          ai_index: { status: ready ? "complete" : "running" },
          text_extraction: {
            status: ready ? "complete" : "failed",
            missing_pages: ready ? [] : [1, 2],
          },
          pages: [1, 2].map((page_number) => ({
            page_number,
            image_url: readerImage,
            width: 400,
            height: 300,
            text: "",
          })),
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/status/") {
      await route.fulfill({
        json: {
          reading_ready: true,
          status: "indexing",
          ai_index: { status: ready ? "complete" : "running" },
          question_bank: {
            status: "not_requested",
            mcq_target: 15,
            theory_target: 10,
            mcq_by_difficulty: {},
            theory_by_difficulty: {},
          },
        },
      });
      return true;
    }
    if (url.pathname === "/api/ai/chat/") {
      const body = route.request().postDataJSON();
      expect(body.slide_id).toBe("reader-a");
      expect(body.page_number).toBe(2);
      expect(body.slide_image_base64).toBeUndefined();
      sent = true;
      await route.fulfill({
        json: { response: "The image shows the heart. [Page 2]" },
      });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  const notice = page.getByRole("status", { name: "Document text status" });
  await expect(notice).toContainText("Preparing study tools");
  await expect(
    notice.getByRole("button", { name: "Retry AI preparation" }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page
    .getByRole("textbox", { name: "Ask Axo about this slide" })
    .fill("Explain the diagram");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByText("The image shows the heart. [Page 2]", { exact: true }),
  ).toBeVisible();
  expect(sent).toBe(true);
  ready = true;
  await expect(notice).toHaveCount(0, { timeout: 25000 });
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
});

test("reader page failures have a working retry instead of an empty document", async ({
  page,
}) => {
  let failed = true;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/" && failed) {
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not load this document" }),
  ).toBeVisible();
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

test("reader navigation saves immediately and resumes the saved page after reload", async ({
  page,
}) => {
  let savedPage = 1;
  const minutes: number[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/progress/") {
      await route.fulfill({
        json: [{ slide: "reader-a", current_page: savedPage }],
      });
      return true;
    }
    if (url.pathname === "/api/progress/update_progress/") {
      const body = route.request().postDataJSON();
      savedPage = body.current_page;
      minutes.push(body.seconds);
      await route.fulfill({ json: body });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Page navigation" })
      .getByRole("button", { name: "Previous" }),
  ).toBeDisabled();
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  await expect.poll(() => savedPage).toBe(2);
  await page.reload();
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  await expect.poll(() => savedPage).toBe(3);
  await expect(
    page
      .getByRole("navigation", { name: "Page navigation" })
      .getByRole("link", { name: "Practise this lecture" }),
  ).toHaveAttribute("href", "/quiz?slide=reader-a");
  expect(
    minutes.every(
      (value) => Number.isInteger(value) && value >= 0 && value < 60,
    ),
  ).toBe(true);
});

test("a failed position save can be retried without losing the visible page", async ({
  page,
}) => {
  let fail = true,
    saved = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/progress/update_progress/") {
      if (!fail) saved = route.request().postDataJSON().current_page;
      await route.fulfill(fail ? { status: 503, json: {} } : { json: {} });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry saving" }),
  ).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Retry saving" }).click();
  await expect.poll(() => saved).toBe(2);
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry saving" })).toHaveCount(
    0,
  );
});

test("course reading preserves failed timed checkpoints across reload and excludes hidden time", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.clock.install();
  let fail = true,
    savedPage = 2;
  const writes: any[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/progress/") {
      await route.fulfill({
        json: [{ slide: "reader-a", current_page: savedPage }],
      });
      return true;
    }
    if (url.pathname === "/api/progress/update_progress/") {
      const body = route.request().postDataJSON();
      writes.push(body);
      if (!fail) savedPage = body.current_page;
      await route.fulfill(fail ? { status: 503, json: {} } : { json: body });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await page.clock.runFor(16000);
  await expect(
    page.getByRole("button", { name: "Retry saving", exact: true }),
  ).toBeVisible();
  const failedCheckpoint = writes[0];
  // The first interval begins before the resumed image finishes loading.
  expect(failedCheckpoint.seconds).toBeGreaterThan(0);
  expect(failedCheckpoint.seconds).toBeLessThanOrEqual(16);
  await page
    .getByRole("navigation", { name: "Page navigation" })
    .getByRole("button", { name: "Next" })
    .click();
  fail = false;
  await page.reload();
  await expect(page.getByAltText("Page 3", { exact: true })).toBeVisible();
  await expect.poll(() => savedPage).toBe(3);
  expect(
    writes.findLast((row) => row.request_id === failedCheckpoint.request_id),
  ).toEqual(failedCheckpoint);
  expect(
    writes.filter((row) => row.request_id === failedCheckpoint.request_id),
  ).toHaveLength(2);
  await page.clock.runFor(16000);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(sessionStorage)
          .filter((key) => key.startsWith("emby:course-reading:"))
          .every(
            (key) => JSON.parse(sessionStorage.getItem(key)!).length === 0,
          ),
      ),
    )
    .toBe(true);
  const total = writes.reduce((sum, row) => sum + row.seconds, 0);
  await page.clock.runFor(30000);
  expect(writes.reduce((sum, row) => sum + row.seconds, 0)).toBe(total);
});

test("course reading clamps an outdated saved page before recording new time", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.clock.install();
  const writes: any[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/progress/") {
      await route.fulfill({ json: [{ slide: "reader-a", current_page: 99 }] });
      return true;
    }
    if (url.pathname === "/api/progress/update_progress/") {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: {} });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 3", { exact: true })).toBeVisible();
  await page.clock.runFor(16000);
  await expect.poll(() => writes.length).toBeGreaterThan(0);
  expect(writes.every((row) => row.current_page === 3 && row.seconds > 0)).toBe(
    true,
  );
});

for (const mode of ["course", "standalone"] as const) {
  test(`${mode} reading recovers an explicitly discarded removed-page save after reload`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const source = mode === "course" ? "reader-a" : "removed-reader";
    const namespace = mode === "course" ? "course-reading" : "deck-reading";
    const key = `emby:${namespace}:${JSON.stringify([42, 1, "material_uploader"])}:${source}`;
    const removed = {
      current_page: 99,
      seconds: 17,
      request_id: "d04f1891-d519-4457-81dc-a32c22443a07",
    };
    const writes: any[] = [];
    let savedPage = 1;
    await fixtures(page, async (route, url) => {
      const progress =
        mode === "course"
          ? "/api/progress/"
          : `/api/decks/${source}/reading-progress/`;
      const save =
        mode === "course" ? "/api/progress/update_progress/" : progress;
      if (url.pathname === save && route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        writes.push(body);
        if (body.current_page === 99) {
          await route.fulfill({
            status: 400,
            json: { code: "reading_page_unavailable", detail: "Page removed" },
          });
        } else {
          savedPage = body.current_page;
          await route.fulfill({ json: body });
        }
        return true;
      }
      if (url.pathname === progress) {
        await route.fulfill({
          json:
            mode === "course"
              ? [{ slide: source, current_page: savedPage }]
              : { current_page: savedPage, total_seconds: 0 },
        });
        return true;
      }
      if (mode === "course") return readerResponse(route, url);
      const pages = [1, 2, 3].map((n) => ({
        id: n,
        slide_number: n,
        image_url: readerImage,
      }));
      if (url.pathname === `/api/decks/${source}/pages/`) {
        await route.fulfill({ json: pages });
        return true;
      }
      if (url.pathname === `/api/decks/${source}/`) {
        await route.fulfill({
          json: {
            id: source,
            title: "Changed document",
            file_type: "pdf",
            page_count: 3,
            processing_status: "completed",
            pages,
          },
        });
        return true;
      }
    });
    await page.addInitScript(
      ({ key, removed }) => {
        if (!sessionStorage.getItem(`${key}:seeded`)) {
          sessionStorage.setItem(key, JSON.stringify([removed]));
          sessionStorage.setItem(`${key}:seeded`, "true");
        }
      },
      { key, removed },
    );
    await page.goto(
      mode === "course" ? `/read/anatomy/${source}` : `/decks/${source}`,
    );
    await expect(page.getByAltText("Page 3", { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Page 99 is no longer available" }),
    ).toContainText("17 seconds");
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Discard this save", exact: true }),
    ).toBeVisible();
    await expect(page.getByAltText("Page 3", { exact: true })).toBeVisible();
    expect(
      writes.filter((row) => row.request_id === removed.request_id).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      writes
        .filter((row) => row.request_id === removed.request_id)
        .every((row) => row.current_page === 99 && row.seconds === 17),
    ).toBe(true);
    const previous =
      mode === "course"
        ? page
            .getByRole("navigation", { name: "Page navigation" })
            .getByRole("button", { name: "Previous" })
        : page.getByTitle("Previous page", { exact: true });
    await previous.click();
    expect(savedPage).toBe(1); // Later saves remain queued until the student chooses recovery.
    await page
      .getByRole("button", { name: "Discard this save", exact: true })
      .click();
    await expect.poll(() => savedPage).toBe(2);
    await expect(
      page.getByRole("button", { name: "Discard this save", exact: true }),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            JSON.parse(sessionStorage.getItem(key) ?? "[]").some(
              (row: any) => row.current_page === 99,
            ),
          key,
        ),
      )
      .toBe(false);
    expect(
      writes
        .filter((row) => row.request_id !== removed.request_id)
        .every((row) => row.current_page <= 3),
    ).toBe(true);
  });
}

test("course reading waits for the page image and stops when progress access is revoked", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.clock.install();
  let imageRequest: Route | undefined,
    revoked = false;
  const writes: any[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/reader-image/") {
      imageRequest = route;
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({
        json: {
          total_pages: 3,
          pages: [1, 2, 3].map((page_number) => ({
            page_number,
            image_url: "http://127.0.0.1:8600/api/reader-image/",
            text: "Page",
          })),
        },
      });
      return true;
    }
    if (url.pathname === "/api/progress/update_progress/") {
      writes.push(route.request().postDataJSON());
      await route.fulfill(revoked ? { status: 403, json: {} } : { json: {} });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a", { waitUntil: "domcontentloaded" });
  await expect.poll(() => Boolean(imageRequest)).toBe(true);
  await page.clock.runFor(30000);
  expect(writes).toEqual([]);
  await imageRequest!.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="white"/></svg>',
  });
  await expect
    .poll(() =>
      page
        .getByAltText("Page 1", { exact: true })
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
    )
    .toBe(true);
  await page.clock.runFor(16000);
  await expect.poll(() => writes.some((row) => row.seconds >= 15)).toBe(true);
  revoked = true;
  await page.clock.runFor(16000);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "no longer available to your class" }),
  ).toBeVisible();
  await expect(
    page.getByRole("article", { name: "Study material" }),
  ).toHaveCount(0);
  const before = writes.length;
  await page.clock.runFor(30000);
  expect(writes).toHaveLength(before);
});

test("mobile reader expands and zooms a page without horizontal layout overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtures(page, readerResponse);
  await page.goto("/read/anatomy/reader-a");
  await page
    .getByRole("button", { name: "Expand page 1", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.getByLabel("Zoom level")).toHaveText("125%");
  await page.getByRole("button", { name: "Fit page", exact: true }).click();
  await expect(page.getByLabel("Zoom level")).toHaveText("100%");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("late AI replies cannot appear in another document", async ({ page }) => {
  const premium = {
    ...profile,
    class_role: "class_head",
    class_head_verified: true,
    is_premium: true,
  };
  let pending: Route | undefined;
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/auth/profile/") {
        await route.fulfill({ json: premium });
        return true;
      }
      if (url.pathname === "/api/ai/chat/") {
        pending = route;
        return true;
      }
      return readerResponse(route, url);
    },
    premium,
  );
  await page.goto(
    "/read/anatomy/reader-a?session=true&step=1&queue=reader-a,reader-b",
  );
  await expect(page.getByRole("button", { name: "Summarise", exact: true })).toHaveCount(0);
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByLabel("Ask Axo about this slide").fill("Can you summarise this page?");
  await page.getByLabel("Ask Axo about this slide").press("Enter");
  await expect.poll(() => Boolean(pending)).toBe(true);
  await page
    .locator("footer")
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/reader-b\?/);
  await expect(
    page
      .getByRole("article", { name: "Study material" })
      .getByAltText("Page 1", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await expect(
    page.getByText("Lecture reader-b — Page 1", { exact: true }),
  ).toBeVisible();
  await pending!.fulfill({
    json: { response: "PRIVATE REPLY FROM THE PREVIOUS DOCUMENT" },
  });
  await expect(page.getByLabel("Ask Axo about this slide")).toBeEnabled();
  await expect(
    page.getByText("PRIVATE REPLY FROM THE PREVIOUS DOCUMENT"),
  ).toHaveCount(0);
});

test("standalone reading resumes, records visible time and restores the saved page after reload", async ({
  page,
}) => {
  test.setTimeout(120000);
  let savedPage = 2;
  const writes: {
    current_page: number;
    seconds: number;
    request_id: string;
  }[] = [];
  await page.clock.install();
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/timed-reader/pages/") {
      await route.fulfill({
        json: [1, 2, 3].map((n) => ({
          id: n,
          slide_number: n,
          image_url: readerImage,
        })),
      });
      return true;
    }
    if (url.pathname === "/api/decks/timed-reader/") {
      await route.fulfill({
        json: {
          id: "timed-reader",
          title: "Timed reader",
          file_type: "pdf",
          page_count: 3,
          processing_status: "completed",
          pages: [1, 2, 3].map((n) => ({
            id: n,
            slide_number: n,
            image_url: readerImage,
          })),
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/timed-reader/reading-progress/") {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        writes.push(body);
        savedPage = body.current_page;
      }
      await route.fulfill({
        json: {
          deck_id: "timed-reader",
          current_page: savedPage,
          total_seconds: 0,
          completed: false,
        },
      });
      return true;
    }
  });
  await page.goto("/decks/timed-reader");
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await page.clock.runFor(16000);
  await expect
    .poll(() => writes.reduce((n, row) => n + row.seconds, 0))
    .toBeGreaterThanOrEqual(15);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => writes.length).toBeGreaterThanOrEqual(2);
  // Hiding the page flushes the last visible second. Wait for that request to
  // settle before checking that time spent in the background is excluded.
  await expect.poll(() => page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(k =>
      k.startsWith("emby:deck-reading:") && k.endsWith(":timed-reader"));
    return key ? JSON.parse(sessionStorage.getItem(key) || "[]").length : -1;
  })).toBe(0);
  const before = writes.reduce((n, row) => n + row.seconds, 0);
  await page.clock.runFor(30000);
  expect(writes.reduce((n, row) => n + row.seconds, 0)).toBe(before);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByTitle("Next page", { exact: true }).click();
  await expect.poll(() => savedPage).toBe(3);
  await page.reload();
  await expect(page.getByAltText("Page 3", { exact: true })).toBeVisible();
});

test("standalone reading keeps navigation during a failed resume and retries unsent progress after reload", async ({
  page,
}) => {
  test.setTimeout(120000);
  let loadFailed = true,
    saveFailed = true;
  const writes: any[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/retry-reader/") {
      await route.fulfill({
        json: {
          id: "retry-reader",
          title: "Retry reader",
          file_type: "pdf",
          page_count: 3,
          processing_status: "completed",
          pages: [1, 2, 3].map((n) => ({
            id: n,
            slide_number: n,
            image_url: readerImage,
          })),
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/retry-reader/reading-progress/") {
      if (route.request().method() === "POST") {
        writes.push(route.request().postDataJSON());
        if (saveFailed) {
          await route.fulfill({ status: 503, json: {} });
          return true;
        }
      } else if (loadFailed) {
        await route.fulfill({ status: 503, json: {} });
        return true;
      }
      await route.fulfill({
        json: {
          deck_id: "retry-reader",
          current_page: 3,
          total_seconds: 0,
          completed: true,
        },
      });
      return true;
    }
  });
  await page.goto("/decks/retry-reader");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not load your saved reading position" }),
  ).toBeVisible();
  await page.getByTitle("Next page", { exact: true }).click();
  loadFailed = false;
  await page.getByRole("button", { name: "Retry reading progress" }).click();
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "has not synced" }),
  ).toBeVisible();
  const first = writes[0];
  saveFailed = false;
  await page.reload();
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await expect
    .poll(
      () => writes.filter((row) => row.request_id === first.request_id).length,
    )
    .toBeGreaterThanOrEqual(2);
  expect(writes.findLast((row) => row.request_id === first.request_id)).toEqual(
    first,
  );
  await expect(
    page.getByRole("alert").filter({ hasText: "has not synced" }),
  ).toHaveCount(0);
});

test("standalone reader recovers from load failure and clamps page controls on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let fail = true;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/reader-deck/") {
      await route.fulfill(
        fail
          ? { status: 503, json: {} }
          : {
              json: {
                id: "reader-deck",
                title: "Mobile deck",
                file_type: "pdf",
                processing_status: "completed",
                pages: [1, 2].map((n) => ({
                  id: n,
                  slide_number: n,
                  image_url: readerImage,
                  width: 400,
                  height: 300,
                })),
              },
            },
      );
      return true;
    }
  });
  await page.goto("/decks/reader-deck");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not load this document" }),
  ).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Study", exact: true })).toHaveCount(0);
  await page.getByLabel("Page number").fill("99");
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await expect(page.getByTitle("Next page", { exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Maximise document" }).click();
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restore document" }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("standalone deck chat sends whole-deck scope and restores persisted history", async ({
  page,
}) => {
  const deck = {
    id: "chat-deck",
    title: "Whole deck anatomy",
    file_type: "pdf",
    processing_status: "completed",
    page_count: 2,
    text_extraction: { status: "complete", total_pages: 2, missing_pages: [] },
    pages: [1, 2].map((slide_number) => ({
      id: slide_number,
      slide_number,
      extracted_text: `Extracted text for page ${slide_number}`,
      image_url: readerImage,
      width: 400,
      height: 300,
    })),
  };
  let history: Array<{
    role: "user" | "assistant";
    content: string;
    created_at: string;
  }> = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/chat-deck/") {
      await route.fulfill({ json: deck });
      return true;
    }
    if (url.pathname === "/api/decks/chat-deck/reading-progress/") {
      await route.fulfill({
        json: {
          current_page: 1,
          total_pages: 2,
          total_seconds: 0,
          completed: false,
        },
      });
      return true;
    }
    if (url.pathname === "/api/ai/chat/history/") {
      expect(url.searchParams.get("deck_id")).toBe("chat-deck");
      await route.fulfill({
        json: { messages: history, disclaimer: "For education only." },
      });
      return true;
    }
    if (url.pathname === "/api/ai/chat/") {
      const body = route.request().postDataJSON();
      expect(body).toEqual({
        deck_id: "chat-deck",
        message: "What is on page two?",
        page_number: 1,
      });
      history = [
        {
          role: "user",
          content: body.message,
          created_at: new Date().toISOString(),
        },
        {
          role: "assistant",
          content: "Page two covers the femoral nerve. [Page 2]",
          created_at: new Date().toISOString(),
        },
      ];
      await route.fulfill({ json: { response: history[1].content } });
      return true;
    }
  });

  await page.goto("/decks/chat-deck");
  await page
    .getByRole("button", { name: "Ask Axo", exact:true })
    .click();
  await page
    .getByRole("textbox", { name: "Ask about this document" })
    .fill("What is on page two?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByText("Page two covers the femoral nerve. [Page 2]", {
      exact: true,
    }),
  ).toBeVisible();

  await page.reload();
  await page
    .getByRole("button", { name: "Ask Axo", exact:true })
    .click();
  await expect(
    page.getByText("What is on page two?", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Page two covers the femoral nerve. [Page 2]", {
      exact: true,
    }),
  ).toBeVisible();
});

test("standalone deck chat keeps failed questions retryable without saving them", async ({
  page,
}) => {
  const deck = {
    id: "chat-deck",
    title: "Whole deck anatomy",
    file_type: "pdf",
    processing_status: "completed",
    page_count: 2,
    text_extraction: { status: "complete", total_pages: 2, missing_pages: [] },
    pages: [1, 2].map((slide_number) => ({
      id: slide_number,
      slide_number,
      extracted_text: `Extracted text for page ${slide_number}`,
      image_url: readerImage,
      width: 400,
      height: 300,
    })),
  };
  let history: Array<{
    role: "user" | "assistant";
    content: string;
    created_at: string;
  }> = [];
  let attempts = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/chat-deck/") {
      await route.fulfill({ json: deck });
      return true;
    }
    if (url.pathname === "/api/decks/chat-deck/reading-progress/") {
      await route.fulfill({
        json: {
          current_page: 1,
          total_pages: 2,
          total_seconds: 0,
          completed: false,
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/chat-deck/question-bank/") {
      await route.fulfill({
        json: { slide_id: null, can_generate: false, needs_assignment: false },
      });
      return true;
    }
    if (url.pathname === "/api/ai/chat/history/") {
      await route.fulfill({
        json: { messages: history, disclaimer: "For education only." },
      });
      return true;
    }
    if (url.pathname === "/api/ai/chat/") {
      attempts += 1;
      const body = route.request().postDataJSON();
      expect(body).toEqual({
        deck_id: "chat-deck",
        message: "What is on page two?",
        page_number: 1,
      });
      if (attempts === 1) {
        await route.fulfill({
          status: 502,
          json: {
            error:
              "The AI provider could not complete the request. Please try again.",
          },
        });
        return true;
      }
      const timestamp = new Date().toISOString();
      history = [
        { role: "user", content: body.message, created_at: timestamp },
        {
          role: "assistant",
          content: "Page two covers the femoral nerve. [Page 2]",
          created_at: timestamp,
        },
      ];
      await route.fulfill({ json: { response: history[1].content } });
      return true;
    }
  });

  await page.goto("/decks/chat-deck");
  await page
    .getByRole("button", { name: "Ask Axo", exact:true })
    .click();
  const question = page.getByRole("textbox", {
    name: "Ask about this document",
  });
  await question.fill("What is on page two?");
  await page.getByRole("button", { name: "Send question" }).click();
  const providerError = page.getByText(
    "The AI provider could not complete the request. Please try again.",
    { exact: true },
  );
  await expect(providerError).toBeVisible();
  await expect(question).toHaveValue("What is on page two?");
  await expect(
    page.getByText("What is on page two?", { exact: true }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByText("Page two covers the femoral nerve. [Page 2]", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(providerError).toHaveCount(0);
  expect(attempts).toBe(2);

  await page.reload();
  await page
    .getByRole("button", { name: "Ask Axo", exact:true })
    .click();
  await expect(
    page.getByText("What is on page two?", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Page two covers the femoral nerve. [Page 2]", {
      exact: true,
    }),
  ).toBeVisible();
});

test("standalone reader reports a download failure visibly", async ({
  page,
}) => {
  const pages = [
    { id: 1, slide_number: 1, image_url: readerImage, width: 400, height: 300 },
  ];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/reader-deck/") {
      await route.fulfill({
        json: {
          id: "reader-deck",
          title: "Download deck",
          file_type: "pdf",
          processing_status: "completed",
          pages,
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/reader-deck/pages/") {
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
  });
  await page.goto("/decks/reader-deck");
  await page.getByTitle("Download page", { exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not download this page" }),
  ).toBeVisible();
  await expect(page.getByTitle("Download page", { exact: true })).toBeEnabled();
});

test("a processing connection failure can be retried through to readable pages", async ({
  page,
}) => {
  let failed = false,
    recovered = false;
  await fixtures(page, async (route, url) => {
    if (url.pathname !== "/api/decks/processing-deck/") return;
    await route.fulfill(
      recovered
        ? {
            json: {
              id: "processing-deck",
              title: "Recovered deck",
              file_type: "pdf",
              processing_status: "completed",
              pages: [
                {
                  id: 1,
                  slide_number: 1,
                  image_url: readerImage,
                  width: 400,
                  height: 300,
                },
              ],
            },
          }
        : !failed
          ? {
              json: {
                id: "processing-deck",
                title: "Processing deck",
                file_type: "pdf",
                processing_status: "processing",
                pages: [],
              },
            }
          : { status: 503, json: {} },
    );
    return true;
  });
  await page.goto("/decks/processing-deck");
  await expect(page.getByText("Preparing your document")).toBeVisible();
  failed = true;
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not check document processing" }),
  ).toBeVisible();
  recovered = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

test("the course reader clears an open page when renewed access is denied", async ({
  page,
}) => {
  let denied = false;
  await fixtures(page, async (route, url) => {
    if (denied && url.pathname.startsWith("/api/slides/reader-a/")) {
      await route.fulfill({ status: 404, json: {} });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  denied = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page).toHaveURL(/\/courses$/);
  await expect(page.getByAltText("Page 1", { exact: true })).toHaveCount(0);
});

test("late resource generation cannot replace the next document's resources", async ({
  page,
}) => {
  const premium = {
    ...profile,
    class_role: "class_head",
    class_head_verified: true,
    is_premium: true,
  };
  let pending: Route | undefined;
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/ai/resources/") {
        if (route.request().postDataJSON().slide_id === "reader-a")
          pending = route;
        else
          await route.fulfill({
            json: {
              textbooks: [
                {
                  title: "Current document reference",
                  chapter: "Current chapter",
                  reason: "Current document",
                },
              ],
            },
          });
        return true;
      }
      return readerResponse(route, url);
    },
    premium,
  );
  await page.goto(
    "/read/anatomy/reader-a?session=true&step=1&queue=reader-a,reader-b",
  );
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Books", exact: true }).click();
  await expect.poll(() => Boolean(pending)).toBe(true);
  await page
    .locator("footer")
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/reader-b\?/);
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Books", exact: true }).click();
  await expect(
    page.getByText("Current document reference", { exact: true }),
  ).toBeVisible();
  const received = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/ai/resources/") &&
      response.request().postDataJSON().slide_id === "reader-a",
  );
  await pending!.fulfill({
    json: {
      textbooks: [
        {
          title: "Previous document private reference",
          chapter: "Old",
          reason: "Old",
        },
      ],
    },
  });
  await received;
  await page.getByRole("button", { name: "Videos", exact: true }).click();
  await page.getByRole("button", { name: "Books", exact: true }).click();
  await expect(
    page.getByText("Current document reference", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Previous document private reference"),
  ).toHaveCount(0);
});

test("resource links distinguish real YouTube results from search suggestions", async ({
  page,
}) => {
  const premium = {
    ...profile,
    class_role: "class_head",
    class_head_verified: true,
    is_premium: true,
  };
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/ai/resources/") {
        await route.fulfill({
          json: {
            youtube: [
              {
                title: "Femoral nerve anatomy",
                query: "femoral nerve anatomy",
                reason: "Relevant to this slide.",
              },
            ],
            textbooks: [
              {
                title: "Clinical Anatomy",
                author: "Sample Author",
                chapter: "Lower limb",
                reason: "Covers this topic.",
              },
            ],
            mcqs: [],
          },
        });
        return true;
      }
      if (url.pathname === "/api/ai/video-suggestions/") {
        await route.fulfill({
          json: {
            source: "youtube_api",
            videos: [
              {
                title: "Femoral nerve dissection",
                channel: "Anatomy Learning",
                duration: "8:24",
                video_id: "verified-video-id",
                url: "https://www.youtube.com/watch?v=verified-video-id",
                thumbnail:
                  "https://i.ytimg.com/vi/verified-video-id/mqdefault.jpg",
              },
            ],
          },
        });
        return true;
      }
      return readerResponse(route, url);
    },
    premium,
  );

  await page.goto("/read/anatomy/reader-a");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Videos", exact: true }).click();
  await expect(
    page.getByText("YouTube video results", { exact: true }),
  ).toBeVisible();
  const watchLink = page.getByRole("link", {
    name: /Femoral nerve dissection.*Watch on YouTube/,
  });
  await expect(watchLink).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=verified-video-id",
  );
  await expect(watchLink).toHaveAttribute("rel", "noopener noreferrer");

  await page.getByRole("button", { name: "Books", exact: true }).click();
  await expect(
    page.getByText("AI-Suggested References", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Suggestions are not verified editions or direct book links.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Search book catalogs" }),
  ).toHaveAttribute(
    "href",
    "https://www.google.com/search?tbm=bks&q=Clinical%20Anatomy%20Sample%20Author",
  );
});

test("video query fallback is labeled as a search rather than a verified video", async ({
  page,
}) => {
  const premium = {
    ...profile,
    class_role: "class_head",
    class_head_verified: true,
    is_premium: true,
  };
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/ai/resources/") {
        await route.fulfill({
          json: {
            youtube: [
              {
                title: "Muscle attachment overview",
                query: "upper limb muscle attachments",
                reason: "Review the attachments.",
              },
            ],
            textbooks: [],
            mcqs: [],
          },
        });
        return true;
      }
      if (url.pathname === "/api/ai/video-suggestions/") {
        await route.fulfill({
          json: {
            source: "ai_suggestions",
            videos: [
              {
                title: "Muscle attachment overview",
                query: "upper limb muscle attachments",
                reason: "Review the attachments.",
              },
            ],
          },
        });
        return true;
      }
      return readerResponse(route, url);
    },
    premium,
  );

  await page.goto("/read/anatomy/reader-a");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Videos", exact: true }).click();
  await expect(
    page.getByText("Video search suggestions", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Suggestions open YouTube search results, not a specific verified video.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: /Muscle attachment overview.*Search on YouTube/,
    }),
  ).toHaveAttribute(
    "href",
    "https://www.youtube.com/results?search_query=upper%20limb%20muscle%20attachments",
  );
});

test("flashcard generation resumes its saved job after reload and allows retry after failure", async ({
  page,
}) => {
  test.setTimeout(120000);
  const premium = {
    ...profile,
    class_role: "class_head",
    class_head_verified: true,
    is_premium: true,
  };
  let generationRequests = 0;
  let statusRequests = 0;
  let failJob = false;
  await page.clock.install();
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/ai/resources/") {
        await route.fulfill({ json: { youtube: [], textbooks: [], mcqs: [] } });
        return true;
      }
      if (url.pathname === "/api/flashcards/") {
        await route.fulfill({ json: { count: 0, results: [] } });
        return true;
      }
      if (url.pathname === "/api/ai/generate-flashcards/") {
        generationRequests++;
        await route.fulfill({
          status: 202,
          json: { job_id: `flashcard-job-${generationRequests}` },
        });
        return true;
      }
      if (url.pathname === "/api/ai/flashcards/flashcard-job-1/") {
        statusRequests++;
        await route.fulfill({
          json: {
            job_id: "flashcard-job-1",
            status: failJob ? "failed" : "running",
            requested_count: 5,
            generated_count: 0,
            error:
              failJob ? "The source could not be processed." : null,
            completed_at: failJob ? "2026-10-23T10:00:00Z" : null,
          },
        });
        return true;
      }
      if (url.pathname === "/api/ai/flashcards/flashcard-job-2/") {
        await route.fulfill({
          json: {
            job_id: "flashcard-job-2",
            status: "running",
            requested_count: 5,
            generated_count: 0,
            error: null,
            completed_at: null,
          },
        });
        return true;
      }
      return readerResponse(route, url);
    },
    premium,
  );

  await page.goto("/read/anatomy/reader-a");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Flashcards", exact: true }).click();
  await page
    .getByRole("button", { name: "Generate Flashcards", exact: true })
    .click();
  await expect.poll(() => generationRequests).toBe(1);
  await page.clock.fastForward(3000);
  await expect.poll(() => statusRequests).toBeGreaterThanOrEqual(1);
  await page.reload();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Flashcards", exact: true }).click();
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("flashcard-generation:reader-a"),
    ),
  ).toBe("flashcard-job-1");
  failJob = true;
  await page.clock.fastForward(3000);
  await expect.poll(() => statusRequests).toBeGreaterThanOrEqual(2);

  await expect(
    page.getByText("The source could not be processed.", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("flashcard-generation:reader-a"),
    ),
  ).toBeNull();
  await page
    .getByRole("button", { name: "Generate Flashcards", exact: true })
    .click();
  await expect.poll(() => generationRequests).toBe(2);
  await expect(
    page.getByRole("button", { name: "Generating...", exact: true }),
  ).toBeDisabled();
});

test("flashcard quota waits keep polling automatically past two minutes", async ({ page }) => {
  let generationRequests = 0;
  let statusRequests = 0;
  let ready = false;
  await page.clock.install();
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/ai/resources/") {
      await route.fulfill({ json: { youtube: [], textbooks: [], mcqs: [] } });
      return true;
    }
    if (url.pathname === "/api/flashcards/") {
      const results = ready ? [{ id: 1, front: "Automatically prepared card", back: "Saved answer", explanation: "" }] : [];
      await route.fulfill({ json: { results, count: results.length } });
      return true;
    }
    if (url.pathname === "/api/ai/generate-flashcards/") {
      generationRequests++;
      await route.fulfill({ status: 202, json: { job_id: "quota-wait" } });
      return true;
    }
    if (url.pathname === "/api/ai/flashcards/quota-wait/") {
      statusRequests++;
      await route.fulfill({ json: { job_id: "quota-wait", status: ready ? "completed" : "queued",
        requested_count: 1, generated_count: ready ? 1 : 0, error: null, completed_at: null,
        next_attempt_at: ready ? null : new Date(Date.now() + 900000).toISOString(),
      } });
      return true;
    }
    return readerResponse(route, url);
  }, { ...profile, class_role: "class_head", class_head_verified: true, is_premium: true });
  await page.goto("/read/anatomy/reader-a");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Flashcards", exact: true }).click();
  await page.getByRole("button", { name: "Generate Flashcards", exact: true }).click();
  await expect.poll(() => generationRequests).toBe(1);
  await page.clock.fastForward(3000);
  await expect(page.getByText(/Your saved request will continue automatically/)).toBeVisible();
  await page.clock.fastForward(180000);
  await expect.poll(() => statusRequests).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("button", { name: "Generating...", exact: true })).toBeDisabled();
  ready = true;
  await page.clock.fastForward(30000);
  await expect(page.getByText("Automatically prepared card", { exact: true })).toBeVisible();
  expect(generationRequests).toBe(1);
});

test("flashcard shortfalls are shown and can be filled in a second generation", async ({
  page,
}) => {
  test.setTimeout(120000);
  const premium = {
    ...profile,
    class_role: "class_head",
    class_head_verified: true,
    is_premium: true,
  };
  let generationRequests = 0;
  let statusRequests = 0;
  let generatedCount = 0;
  await page.clock.install();
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/ai/resources/") {
        await route.fulfill({ json: { youtube: [], textbooks: [], mcqs: [] } });
        return true;
      }
      if (url.pathname === "/api/flashcards/") {
        const results = Array.from({ length: generatedCount }, (_, index) => ({
          id: index + 1,
          front: `Question ${index + 1}`,
          back: `Answer ${index + 1}`,
          explanation: "",
        }));
        await route.fulfill({ json: { count: results.length, results } });
        return true;
      }
      if (url.pathname === "/api/ai/generate-flashcards/") {
        generationRequests++;
        await route.fulfill({
          status: 202,
          json: { job_id: `shortfall-job-${generationRequests}` },
        });
        return true;
      }
      if (url.pathname.startsWith("/api/ai/flashcards/shortfall-job-")) {
        statusRequests++;
        const completed = url.pathname.endsWith("shortfall-job-1/") ? 3 : 5;
        generatedCount = completed;
        await route.fulfill({
          json: {
            job_id: url.pathname.includes("shortfall-job-1")
              ? "shortfall-job-1"
              : "shortfall-job-2",
            status: "completed",
            requested_count: 5,
            generated_count: completed,
            error: null,
            completed_at: "2026-10-23T10:00:00Z",
          },
        });
        return true;
      }
      return readerResponse(route, url);
    },
    premium,
  );

  await page.goto("/read/anatomy/reader-a");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button", { name: "Flashcards", exact: true }).click();
  await page
    .getByRole("button", { name: "Generate Flashcards", exact: true })
    .click();
  await expect.poll(() => generationRequests).toBe(1);
  await page.clock.fastForward(3000);
  await expect.poll(() => statusRequests).toBe(1);
  await expect(
    page.getByText(
      "Generated 3 of 5 requested flashcards. Generate the remaining flashcards to continue.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText("Question 3", { exact: true })).toBeVisible();

  await page
    .getByRole("button", { name: "Generate remaining flashcards", exact: true })
    .click();
  await expect.poll(() => generationRequests).toBe(2);
  await page.clock.fastForward(3000);
  await expect.poll(() => statusRequests).toBe(2);
  await expect(page.getByText("Question 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Generate remaining flashcards", exact: true }),
  ).toHaveCount(0);
});

test("standalone page download succeeds after reauthorizing its file link", async ({
  page,
}) => {
  let accessChecks = 0;
  const pages = [
    { id: 1, slide_number: 1, image_url: readerImage, width: 400, height: 300 },
  ];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/reader-deck/") {
      await route.fulfill({
        json: {
          id: "reader-deck",
          title: "Download deck",
          file_type: "pdf",
          processing_status: "completed",
          pages,
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/reader-deck/pages/") {
      accessChecks++;
      await route.fulfill({ json: pages });
      return true;
    }
  });
  await page.goto("/decks/reader-deck");
  const download = page.waitForEvent("download");
  await page.getByTitle("Download page", { exact: true }).click();
  expect(await (await download).failure()).toBeNull();
  expect(accessChecks).toBeGreaterThan(0);
});

test("a broken standalone page has a working image retry", async ({ page }) => {
  let broken = true;
  await fixtures(page, async (route, url) => {
    const pages = [
      {
        id: 1,
        slide_number: 1,
        image_url: broken ? "https://storage.invalid/broken.jpg" : readerImage,
        width: 400,
        height: 300,
      },
    ];
    if (url.pathname === "/api/decks/reader-deck/") {
      await route.fulfill({
        json: {
          id: "reader-deck",
          title: "Image retry",
          file_type: "pdf",
          processing_status: "completed",
          pages,
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/reader-deck/pages/") {
      await route.fulfill({ json: pages });
      return true;
    }
  });
  await page.goto("/decks/reader-deck");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "This page could not be displayed" }),
  ).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByAltText("Page 1", { exact: true })).toHaveAttribute(
    "src",
    readerImage,
  );
  await expect(
    page.getByText("This page could not be displayed.", { exact: false }),
  ).toHaveCount(0);
});

test("a failed saved-position lookup cannot overwrite it and supports retry", async ({
  page,
}) => {
  let failed = true;
  const writes: number[] = [];
  await page.clock.install();
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/progress/") {
      await route.fulfill(
        failed
          ? { status: 503, json: {} }
          : { json: [{ slide: "reader-a", current_page: 3 }] },
      );
      return true;
    }
    if (url.pathname === "/api/progress/update_progress/") {
      writes.push(route.request().postDataJSON().current_page);
      await route.fulfill({ json: {} });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(
    page.getByRole("button", { name: "Retry saved position" }),
  ).toBeVisible();
  await page.clock.fastForward(61000);
  expect(writes).toEqual([]);
  failed = false;
  await page.getByRole("button", { name: "Retry saved position" }).click();
  await expect(page.getByAltText("Page 3", { exact: true })).toBeVisible();
  await page.clock.runFor(16000);
  await expect.poll(() => writes).toEqual([3]);
});

test("reading home retries a failed library request and reopens a recent document", async ({
  page,
}) => {
  test.setTimeout(90000);
  let failed = true;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/subjects/" && failed) {
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
    if (["/api/progress/recent/", "/api/progress/"].includes(url.pathname)) {
      await route.fulfill({
        json: [
          {
            id: 1,
            slide: "reader-a",
            current_page: 2,
            total_pages: 3,
            progress_percentage: 66,
          },
        ],
      });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not load your reading library" }),
  ).toBeVisible();
  await expect(
    page.getByText("No subjects available yet.", { exact: false }),
  ).toHaveCount(0);
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  const recent = page.getByRole("link").filter({ hasText: "Lecture reader-a" });
  await expect(recent).toHaveAttribute("href", "/read/anatomy/reader-a");
  await recent.click();
  await expect(page).toHaveURL(/\/read\/anatomy\/reader-a$/, {
    timeout: 45000,
  });
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
});

test("document library retries a failed list and opens the saved deck", async ({
  page,
}) => {
  test.setTimeout(90000);
  const hydrationErrors: string[] = [];
  page.on("pageerror", error => {
    if (/hydration|hydrating/i.test(error.message)) hydrationErrors.push(error.message);
  });
  let failed = true;
  const deck = {
    id: "reader-deck",
    title: "Library document",
    file_type: "pdf",
    file_size: 1000,
    processing_status: "completed",
    page_count: 1,
    pages: [
      {
        id: 1,
        slide_number: 1,
        image_url: readerImage,
        width: 400,
        height: 300,
      },
    ],
  };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/") {
      await route.fulfill(
        failed ? { status: 503, json: {} } : { json: [deck] },
      );
      return true;
    }
    if (url.pathname === "/api/decks/reader-deck/") {
      await route.fulfill({ json: deck });
      return true;
    }
  });
  await page.goto("/decks");
  await expect(page.getByRole("heading", { name: "Upload to class" })).toBeVisible();
  expect(hydrationErrors).toEqual([]);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not load your documents" }),
  ).toBeVisible();
  await expect(page.getByText("No documents yet", { exact: true })).toHaveCount(
    0,
  );
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Library document" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View", exact: true }).click();
  await expect(page).toHaveURL(/\/decks\/reader-deck$/, { timeout: 45000 });
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

test("saved question bank shows 5 each and permits an uploader to retry without interrupting reading", async ({
  page,
}) => {
  let attempts = 0;
  let ready = false;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({
        json: {
          total_pages: 1,
          can_reprocess: true,
          text_extraction: { status: "complete" },
          pages: [
            { page_number: 1, image_url: readerImage, width: 400, height: 300 },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/status/") {
      await route.fulfill({
        json: {
          question_bank: {
            status: ready ? "completed" : "partial",
            mcq_target: 15,
            theory_target: 10,
            mcq_by_difficulty: ready
              ? { easy: 5, medium: 5, hard: 5 }
              : { easy: 3 },
            theory_by_difficulty: ready ? { easy: 2, medium: 4, hard: 4 } : {},
            represented_pages: [1],
            source_pages: 5,
            needs_review: ready ? 0 : 2,
          },
        },
      });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/generate-questions/") {
      attempts++;
      expect(route.request().postDataJSON()).toEqual({ force: true });
      ready = attempts > 1;
      await route.fulfill(
        ready
          ? { status: 202, json: { queued: true } }
          : { status: 503, json: {} },
      );
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  const notice = page.getByRole("status", { name: "Saved question bank" });
  await expect(notice).toContainText("Target: 15 MCQs");
  await expect(notice).toContainText("2 question(s) awaiting review");
  await notice
    .getByRole("button", { name: "Retry question generation" })
    .click();
  await expect(notice.getByRole("alert")).toBeVisible();
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await notice
    .getByRole("button", { name: "Retry question generation" })
    .click();
  await expect(notice).toContainText("Saved 15 MCQs");
  await expect(notice).toContainText("100%");
  await expect(notice).toContainText("cite 1 of 5 source pages");
  expect(attempts).toBe(2);
});

test("saved question bank continues from a quota wait without another generation click", async ({ page }) => {
  let requested = false;
  let ready = false;
  let generationRequests = 0;
  await page.clock.install();
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/reader-a/content/") {
      await route.fulfill({ json: { total_pages: 1, can_prepare_ai: true, can_reprocess: true,
        text_extraction: { status: "complete" },
        pages: [{ page_number: 1, image_url: readerImage, width: 400, height: 300 }],
      } });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/status/") {
      await route.fulfill({ json: { question_bank: {
        status: ready ? "completed" : requested ? "partial" : "not_requested",
        next_attempt_at: requested && !ready ? new Date(Date.now() + 60000).toISOString() : null,
        mcq_target: 15, theory_target: 10,
        mcq_by_difficulty: ready ? { easy: 5, medium: 5, hard: 5 } : { easy: 1 },
        theory_by_difficulty: ready ? { easy: 2, medium: 4, hard: 4 } : {},
      } } });
      return true;
    }
    if (url.pathname === "/api/slides/reader-a/generate-questions/") {
      generationRequests++;
      requested = true;
      await route.fulfill({ status: 202, json: { queued: true } });
      return true;
    }
    return readerResponse(route, url);
  });
  await page.goto("/read/anatomy/reader-a");
  const notice = page.getByRole("status", { name: "Saved question bank" });
  await notice.getByRole("button", { name: "Prepare saved questions" }).click();
  await expect(notice).toContainText("Preparation will resume automatically");
  await expect(notice.getByRole("button", { name: "Retry question generation" })).toHaveCount(0);
  ready = true;
  await page.clock.fastForward(5000);
  await expect(notice).toContainText("100%");
  expect(generationRequests).toBe(1);
});

test("saved question bank failure does not stop reading or offer students a generation button", async ({
  page,
}) => {
  let statusRequests = 0;
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/slides/reader-a/status/") {
        statusRequests++;
        if (statusRequests === 2) {
          await route.fulfill({ status: 503, json: {} });
        } else {
          await route.fulfill({
            json: {
              question_bank: {
                status: statusRequests === 1 ? "running" : "failed",
                mcq_target: 15,
                theory_target: 10,
                mcq_by_difficulty: {},
                theory_by_difficulty: {},
              },
            },
          });
        }
        return true;
      }
      return readerResponse(route, url);
    },
    { ...profile, class_role: "student" },
  );
  await page.goto("/read/anatomy/reader-a");
  const notice = page.getByRole("status", { name: "Saved question bank" });
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await expect
    .poll(() => statusRequests, { timeout: 20000 })
    .toBeGreaterThanOrEqual(3);
  await expect(notice).toContainText("uploader or class head");
  await expect(notice.getByRole("alert")).toHaveCount(0);
  await expect(
    notice.getByRole("button", { name: "Retry question generation" }),
  ).toHaveCount(0);
});

test("standalone bank assignment filters modules and recovers after a failed submission", async ({
  page,
}) => {
  let linked = false;
  let requests = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/bank-deck/") {
      await route.fulfill({
        json: {
          id: "bank-deck",
          title: "Standalone bank",
          file_type: "pdf",
          processing_status: "completed",
          text_extraction: { status: "complete" },
          pages: [
            {
              slide_number: 1,
              image_url: readerImage,
              width: 400,
              height: 300,
            },
          ],
        },
      });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-catalogue/") {
      await route.fulfill({ json: { ...catalogue, blocks: [block, { id: "wrong", name: "Other course module", subject: "other" }] } });
      return true;
    }
    if (url.pathname === "/api/decks/bank-deck/question-bank/") {
      if (route.request().method() === "POST") {
        requests++;
        expect(route.request().postDataJSON()).toEqual({
          subject: "anatomy",
          block: "upper",
          topic: topic.id,
        });
        if (requests === 1) {
          await route.fulfill({ status: 503, json: {} });
          return true;
        }
        linked = true;
      }
      await route.fulfill({
        json: linked
          ? {
              slide_id: "explicit-source-9",
              can_generate: true,
              needs_assignment: false,
              question_bank: {
                status: "completed",
                mcq_target: 15,
                theory_target: 10,
                mcq_by_difficulty: { easy: 5, medium: 5, hard: 5 },
                theory_by_difficulty: { easy: 2, medium: 4, hard: 4 },
              },
            }
          : {
              slide_id: null,
              can_generate: true,
              needs_assignment: true,
              question_bank: null,
            },
      });
      return true;
    }
  });
  await page.goto("/decks/bank-deck");
  const setup = page.getByLabel("Standalone question setup");
  await setup
    .getByRole("combobox", { name: "Course", exact: true })
    .selectOption("anatomy");
  await expect(
    setup
      .getByRole("combobox", { name: "Module", exact: true })
      .locator("option"),
  ).toHaveCount(2);
  await setup
    .getByRole("combobox", { name: "Module", exact: true })
    .selectOption("upper");
  await expect(setup.getByRole("button", { name: "Prepare saved questions" })).toBeDisabled();
  await setup.getByRole("combobox", { name: "Topic", exact: true }).selectOption(topic.id);
  await setup.getByRole("button", { name: "Prepare saved questions" }).click();
  await expect(setup.getByRole("alert")).toContainText("Could not prepare");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await setup.getByRole("button", { name: "Prepare saved questions" }).click();
  await expect(
    page.getByRole("status", { name: "Saved question bank" }),
  ).toContainText("Saved 15 MCQs");
  await page.reload();
  await expect(
    page.getByRole("status", { name: "Saved question bank" }),
  ).toContainText("100%");
  await expect(page.getByLabel("Standalone question setup")).toHaveCount(0);
  expect(requests).toBe(2);
});

test("standalone bank setup reserves assignment for uploaders while students keep reading", async ({
  page,
}) => {
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/decks/student-bank/") {
        await route.fulfill({
          json: {
            id: "student-bank",
            title: "Student deck",
            file_type: "pdf",
            processing_status: "completed",
            pages: [
              {
                slide_number: 1,
                image_url: readerImage,
                width: 400,
                height: 300,
              },
            ],
          },
        });
        return true;
      }
      if (url.pathname === "/api/decks/student-bank/question-bank/") {
        await route.fulfill({
          json: { slide_id: null, can_generate: false, needs_assignment: true },
        });
        return true;
      }
    },
    { ...profile, class_role: "student" },
  );
  await page.goto("/decks/student-bank");
  await expect(page.getByLabel("Standalone question setup")).toContainText(
    "Ask the uploader or class head",
  );
  await expect(page.getByLabel("Course", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Prepare saved questions" }),
  ).toHaveCount(0);
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
});

test("production repair: class hub opens credit-funded library tutor and preserves failed question", async ({
  page,
}) => {
  test.setTimeout(120000);
  let sends = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/auth/class/my-class/") {
      await route.fulfill({
        json: {
          id: 1,
          set_name: "Year 1",
          school_name: "Test School",
          member_count: 5,
          class_heads: [],
          code: "123456",
        },
      });
      return true;
    }
    if (url.pathname === "/api/ai/chat/history/") {
      await route.fulfill({ json: { messages: [] } });
      return true;
    }
    if (url.pathname === "/api/ai/chat/") {
      expect(route.request().postDataJSON()).toEqual({
        scope: "library",
        message: "Explain the femoral nerve",
      });
      sends++;
      await route.fulfill(
        sends === 1
          ? {
              status: 502,
              json: { error: "Provider unavailable. Please retry." },
            }
          : {
              json: {
                response: "The femoral nerve is described in your lecture [1].",
                balance: 19,
                sources: [{ citation: 1, title: "Anatomy lecture", page: 2 }],
              },
            },
      );
      return true;
    }
  });
  await page.goto("/class");
  await expect(
    page.getByRole("heading", { name: "My class", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Class subjects/ }),
  ).toHaveAttribute("href", "/courses");
  await page.getByRole("button", { name: "Ask Axo", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Question for Axo" })
    .fill("Explain the femoral nerve");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Provider unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Question for Axo" }),
  ).toHaveValue("Explain the femoral nerve");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByText("The femoral nerve is described in your lecture [1]."),
  ).toBeVisible();
  await page.getByText("Slide sources", { exact: true }).click();
  await expect(page.getByText("[1] Anatomy lecture · Page 2")).toBeVisible();
});

test("production repair: manual battle reaches lobby and recognizes user ID rather than profile ID", async ({
  page,
}) => {
  test.setTimeout(120000);
  let payload: any;
  await fixtures(page, async (route, url) => {
    if (
      url.pathname === "/api/battles/" &&
      route.request().method() === "POST"
    ) {
      payload = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { id: 91 } });
      return true;
    }
    if (url.pathname === "/api/battles/91/") {
      await route.fulfill({
        json: {
          id: 91,
          code: "ABC234",
          host: 42,
          questions: payload.manual_questions,
        },
      });
      return true;
    }
  });
  await page.routeWebSocket("ws://127.0.0.1:8600/ws/battle/91/**", (socket) => {
    socket.send(
      JSON.stringify({
        type: "battle_state",
        state: {
          status: "scheduled",
          current_question_index: -1,
          total_questions: 1,
        },
        participants: [],
      }),
    );
  });
  await page.goto("/battles/create");
  await page.getByLabel("Battle title", { exact: true }).fill("Revision game");
  await page
    .getByRole("textbox", { name: "Question 1 text" })
    .fill("Which option is correct?");
  for (let i = 1; i <= 4; i++)
    await page
      .getByRole("textbox", { name: `Question 1 option ${i}` })
      .fill(`Answer ${i}`);
  await page
    .getByRole("radio", { name: "Question 1 correct answer 2" })
    .check();
  await page.getByRole("button", { name: "Create lobby", exact: true }).click();
  await expect(page).toHaveURL(/battles\/91$/);
  await expect(page.getByText("ABC234", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start Battle", exact: true }),
  ).toBeVisible();
  expect(payload.question_source).toBe("manual");
  expect(payload.manual_questions[0].correct_index).toBe(1);
  await page.getByText("Review questions before starting (1)").click();
  await expect(page.getByText("Correct answer: Answer 2")).toBeVisible();
});

test("production repair: profile privacy controls save and survive reload", async ({
  page,
}) => {
  test.setTimeout(120000);
  let privacy = { public_profile: true, public_rank: true };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/stats/me/") {
      if (route.request().method() === "PATCH")
        privacy = { ...privacy, ...route.request().postDataJSON() };
      await route.fulfill({
        json: { id: 9, points: 10, current_streak: 0, rank: 1, ...privacy },
      });
      return true;
    }
  });
  await page.goto("/profile");
  await page
    .getByRole("checkbox", { name: "Public profile", exact: true })
    .uncheck();
  await expect.poll(() => privacy.public_profile).toBe(false);
  await expect(
    page.getByRole("checkbox", { name: "Public ranking", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("checkbox", { name: "Public ranking", exact: true })
    .uncheck();
  await expect.poll(() => privacy.public_rank).toBe(false);
  await page.reload();
  await expect(
    page.getByRole("checkbox", { name: "Public profile", exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Public ranking", exact: true }),
  ).not.toBeChecked();
});

test("mobile study screens use the compact mark and keep patterns outside active review", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 320, height: 860 });
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/learning/practice/options/") {
      await route.fulfill({
        json: {
          mode: "HISTOLOGY",
          seconds_per_station: 30,
          sections: [{ code: "A", label: "Connective tissue", count: 12 }],
          entitlement: {
            is_premium: false,
            max_stations: 5,
            rounds_used: 1,
            rounds_limit: 5,
            rounds_remaining: 4,
            stations_available: 12,
          },
        },
      });
      return true;
    }
    if (url.pathname === "/api/flashcards/due/") {
      await route.fulfill({
        json: [
          {
            id: 11,
            front: "First prompt",
            back: "First answer",
            explanation: "A longer explanation. ".repeat(12),
          },
        ],
      });
      return true;
    }
  });
  await page.goto("/histology");
  const home = page.getByRole("link", { name: "Emby home", exact: true });
  await expect(home.locator("img")).toHaveAttribute("src", "/brand/logo/E-primary.svg");
  await expect(page.locator('[data-pattern="practical"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Start 5-station round" })).toBeEnabled();
  await page.goto("/class/announcements");
  await expect(page.locator('[data-pattern="announcement"]')).toBeVisible();

  await page.goto("/flashcards/study");
  const card = page.getByRole("button", { name: /First prompt/ });
  await expect(card).toBeVisible();
  await expect(page.locator("[data-pattern]")).toHaveCount(0);
  await card.press("Space");
  const answer = page.getByRole("button", { name: /First answer/ });
  await expect(answer).toHaveAttribute("aria-expanded", "true");
  const ratings = page.getByRole("group", { name: "Rate this flashcard" });
  await expect(ratings).toBeVisible();
  expect((await ratings.boundingBox())!.y).toBeGreaterThanOrEqual(
    await answer.evaluate((el) => el.getBoundingClientRect().bottom),
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await answer.press("Enter");
  await expect(card).toHaveAttribute("aria-expanded", "false");
});


test("practice validates topic, preselects class materials and resets dependent fields", async ({ page }) => {
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/practice-options/") {
      const params = url.searchParams;
      expect(params.get("subject")).toBe("anatomy");
      expect(params.get("class_group")).toBe("1");
      expect(params.get("topic")).toBe(topic.id);
      await route.fulfill({
        json: {
          scope_label:
            "Year 1 · Anatomy · Hand · Bones" + (params.has("material") ? " · Tutorial handout" : ""),
          available: { medium: 5 },
        },
      });
      return true;
    }
  });
  await page.goto("/quiz?material=hand-notes");
  const pick = (name: string) => page.getByRole("combobox", { name, exact: true });
  const start = page.getByRole("button", { name: "Start practice", exact: true });
  await expect(page.getByText("Year 1 · Anatomy · Hand · Bones · Tutorial handout")).toBeVisible();
  await expect(pick("Uploaded material")).toHaveValue("material:hand-notes");
  await expect(start).toBeEnabled();
  await pick("Course").selectOption("physiology");
  for (const field of ["Block", "Topic", "Uploaded material"]) await expect(pick(field)).toHaveValue("");
  await expect(start).toBeDisabled();
  await page.goto("/quiz");
  await page.getByRole("button", { name: /Choose what to practise/ }).click();
  await pick("Course").selectOption("anatomy");
  await pick("Block").selectOption("upper");
  await expect(start).toBeDisabled();
  await pick("Topic").selectOption("topic:" + topic.id);
  await expect(start).toBeEnabled();
  await page.goto("/quiz?slide=outside-class");
  await expect(page.getByText(/unavailable in your class/)).toBeVisible();
  await expect(start).toBeDisabled();
});

test("practice rejects conflicting links and offers an available difficulty in the same topic", async ({ page }) => {
  let checks = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname !== "/api/quiz-attempts/practice-options/") return;
    checks++;
    await route.fulfill({ json: {
      scope_label: "Anatomy · Upper limb · Hand · Bones",
      available: { easy: 5, medium: 0, hard: 0 },
    } });
    return true;
  });
  const start = page.getByRole("button", { name: "Start practice", exact: true });
  for (const query of [
    "slide=practice-deck&subject=physiology",
    "topic=missing&sub_block=hand",
    "topic=" + topic.id + "&block=other",
    "material=hand-notes&class_group=2",
    "slide=practice-deck&slide=other",
  ]) {
    await page.goto("/quiz?" + query);
    await expect(page.getByText(/unavailable in your class/)).toBeVisible();
    await expect(start).toBeDisabled();
  }
  expect(checks).toBe(0);
  await page.goto("/quiz?subject=anatomy&topic=" + topic.id + "&slide=practice-deck");
  await page.getByRole("button", { name: "Try easy (5 available)" }).click();
  await expect(page.getByRole("combobox", { name: "Uploaded material" })).toHaveValue("slide:practice-deck");
  await expect(start).toBeEnabled();
});

const clinicalProfile = { ...profile, study_phase: "clinical", study_stage: "path_pharm", on_posting: true };
test("study stage personalises desktop and mobile tools, and a posting stays independent", async ({
  page,
}) => {
  await fixtures(page, undefined, clinicalProfile);
  await page.goto("/quiz");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const name of ["Pathology pots", "Microscopic slides", "Postings", "Integrated cases"])
    await expect(nav.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("link", { name: /Steeplechase|Histology/ })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Postings" }).click();
  await page.getByLabel("Current posting").selectOption("Surgery");
  await page.getByRole("checkbox").first().check();
  await page.reload();
  await expect(page.getByText("1 of 4 done")).toBeVisible();
  await page.goto("/histology");
  await expect(page.getByRole("heading", { name: "Check your study stage" })).toBeVisible();
});

test("study stage restricts BMS tools and saves changes without changing membership", async ({ page }) => {
  let saved = false;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/auth/profile/update/") {
      const data = route.request().postDataJSON();
      expect(data).toEqual({ study_phase: "clinical", study_stage: "final_year", on_posting: true });
      saved = true;
      await route.fulfill({ json: { user: { ...profile, ...data } } });
      return true;
    }
  });
  await page.goto("/study-path");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Histology" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Steeplechase" })).toBeVisible();
  await page.getByRole("radio", { name: "Clinical", exact: true }).check();
  await page.getByRole("radio", { name: /Final year/ }).check();
  await page.getByRole("radio", { name: "Yes" }).check();
  await page.getByRole("button", { name: "Save study stage" }).click();
  await expect(page).toHaveURL(/dashboard/);
  await expect(nav.getByRole("link", { name: "Postings" })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Histology|Steeplechase|Pathology pots/ })).toHaveCount(0);
  expect(saved).toBeTruthy();
});

test("study stage onboarding requires all three answers including an explicit no", async ({ page }) => {
  let completed = false;
  let habits:Record<string,unknown> = {};
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/auth/onboarding/questions/") {
        await route.fulfill({json:[
          {id:22,question_text:"What are your primary learning goals?",question_type:"text"},
          {id:17,question_text:"Which subjects do you find most challenging?",question_type:"choice",options:["Anatomy","Physiology"]},
        ]});
        return true;
      }
      if (url.pathname === "/api/student/habits") {
        if(route.request().method()==="PUT") habits=route.request().postDataJSON();
        await route.fulfill({json:habits});
        return true;
      }
      if (url.pathname === "/auth/class/validate-code/") {
        await route.fulfill({ json: { valid: true } });
        return true;
      }
      if (url.pathname === "/auth/onboarding/submit/") {
        const data = route.request().postDataJSON();
        expect(data).toMatchObject({
          class_code: "123456",
          study_phase: "clinical",
          study_stage: "obgyn_paeds",
          on_posting: false,
        });
        completed = true;
        await route.fulfill({ json: { user: { ...profile, ...data, onboarding_completed: true } } });
        return true;
      }
    },
    { ...profile, onboarding_completed: false },
  );
  await page.goto("/onboarding");
  await page.getByRole("button", { name: /^Student/ }).click();
  const next = page.getByRole("button", { name: "Continue", exact: true });
  await next.click();
  await page.getByLabel("School Name").fill("Test School");
  await page.getByLabel("Set Name").fill("Year 1");
  await page.getByLabel("Class Code").fill("123456");
  await next.click();
  await page.getByRole("radio", { name: "Clinical", exact: true }).check();
  await page.getByRole("radio", { name: /Oby, Gynae/ }).check();
  await expect(next).toBeDisabled();
  await page.getByRole("radio", { name: "No", exact: true }).check();
  await page.getByPlaceholder("Your answer...").fill("Prepare for an OSCE at PRIVATE");
  await page.getByRole("radio",{name:"Anatomy",exact:true}).click();
  await expect(page.getByText("Exam focus",{exact:true})).toBeVisible();
  await expect(page.getByText(/What does the median nerve supply/)).toBeVisible();
  await page.getByRole("button",{name:"15 min",exact:true}).click();
  await next.click();
  await page.getByRole("button", { name: "Complete Setup" }).click();
  await expect(page).toHaveURL(/dashboard/);
  expect(completed).toBeTruthy();
  expect(habits).toMatchObject({goal:"clinical",subject:"anatomy",minutes:15});
  expect(JSON.stringify(habits)).not.toContain("PRIVATE");
  await expect(page.getByText("Your next 15 minutes")).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: /Histology|Steeplechase|Pathology pots|Postings/ }),
  ).toHaveCount(0);
});

test("integrated cases reveal reasoning and source labels only after an answer", async ({ page }) => {
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/ai/integrated-case/") {
        expect(route.request().postDataJSON()).toEqual({ focus: "Tutorial" });
        const entry = { title: "Lecture 2", page: 3, reasoning: "Connect the findings." };
        await route.fulfill({
          json: {
            stem: "Which finding fits?",
            options: ["First", "Second", "Third", "Fourth"],
            answer: 1,
            rationale: "Compare each finding.",
            connections: { pharmacology: entry, haematology: entry },
          },
        });
        return true;
      }
    },
    clinicalProfile,
  );
  await page.goto("/integrated-cases");
  await page.getByLabel("Topic from your class slides").fill("Tutorial");
  await page.getByRole("button", { name: "Build a case" }).click();
  await expect(page.getByRole("button", { name: "Check my reasoning" })).toBeDisabled();
  await expect(page.getByText("Compare each finding.")).toHaveCount(0);
  await page.getByRole("radio", { name: "Second" }).check();
  await page.getByRole("button", { name: "Check my reasoning" }).click();
  await expect(page.getByText("You chose the best answer.")).toBeVisible();
  await expect(page.getByText("Lecture 2 · p. 3")).toHaveCount(2);
  await page.goto("/pathology-pots");
  await page.getByRole("button", { name: "All class files" }).click();
  await page.getByText("Guided observation").first().click();
  await page.getByRole("button", { name: "Next prompt" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  await expect(page.getByRole("link", { name: "Practise this file" }).last()).toHaveAttribute(
    "href",
    "/quiz?material=hand-notes",
  );
});

test("class switch requires a code, reloads membership and drops old upload privileges", async ({ page }) => {
  let joined = false;
  const destination = {
    ...profile,
    class_group: 2,
    set_name: "Experience",
    class_role: "student",
    class_code: "654321",
  };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/auth/class/join/") {
      expect(route.request().postDataJSON()).toEqual({ class_code: "654321" });
      joined = true;
      await route.fulfill({ json: { class: { id: 2 } } });
      return true;
    }
    if (url.pathname === "/auth/profile/" && joined) {
      await route.fulfill({ json: destination });
      return true;
    }
    if (url.pathname === "/auth/class/my-class/") {
      const identity = joined ? destination : profile;
      await route.fulfill({
        json: {
          id: identity.class_group,
          school_name: identity.school_name,
          set_name: identity.set_name,
          class_heads: [],
          member_count: 10,
        },
      });
      return true;
    }
  });
  await page.goto("/class");
  await page.getByText("Change class", { exact: true }).click();
  const change = page.getByRole("button", { name: "Switch to this class" });
  await expect(change).toBeDisabled();
  await page.getByLabel("Class code").fill("654321");
  await change.click();
  await expect(page.getByText("Experience", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Year 1", { exact: true })).toHaveCount(0);
  expect(joined).toBeTruthy();
  const current = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") || "{}"));
  expect(current).toMatchObject({ class_group: 2, class_role: "student", set_name: "Experience" });
});

const deckOnlyProfile = { ...profile };
for (const key of ["study_phase", "study_stage", "on_posting"]) Reflect.deleteProperty(deckOnlyProfile, key);

test("single-deck API requires an exact class deck and a matching question bank", async ({ page }) => {
  const requests: string[] = [];
  let starts = 0;
  let wrongBank = true;
  await fixtures(page, async (route, url) => {
    requests.push(url.pathname);
    const slide = { ...catalogue.files[0], class_group: 1 };
    const lists: Record<string, unknown> = {
      "/api/subjects/": [{ ...subject, class_group: 1 }, { id: "foreign", name: "Other course", class_group: 2 }],
      "/api/blocks/": [{ ...block, sub_blocks: [{ ...sub, topics: [topic] }] }],
      "/api/slides/": { results: [
        slide,
        { ...slide, id: "outside", title: "Other class", class_group: 2 },
        { ...slide, id: "wrong-parent", title: "Broken ancestry", block: "elsewhere" },
      ] },
    };
    if (lists[url.pathname]) {
      await route.fulfill({ json: lists[url.pathname] });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-options/") {
      expect(url.searchParams.get("slide")).toBe(slide.id);
      await route.fulfill({ json: {
        slide: wrongBank ? "outside" : slide.id, title: slide.title, available: { medium: 5 },
      } });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/" && route.request().method() === "POST") {
      starts++;
      expect(route.request().postDataJSON()).toMatchObject({
        class_group: 1, subject: subject.id, block: block.id, sub_block: sub.id, topic: topic.id, slide: slide.id,
      });
      await route.fulfill({ json: { id: "practice-example" }, status: 201 });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-example/") {
      await route.fulfill({ json: {
        id: "practice-example", status: "in_progress", exam_type: "practice", is_timed: false,
        subject_name: subject.name, block_name: block.name, topic_name: topic.name, slide_name: slide.title,
        configuration: {}, responses: [], questions: [
          { id: "q", question_type: "mcq", question_text: "Question one", option_a: "A", option_b: "B" },
        ],
      } });
      return true;
    }
  }, deckOnlyProfile);
  await page.setViewportSize({ width: 360, height: 800 });
  const pick = (name: string) => page.getByRole("combobox", { name, exact: true });
  const start = page.getByRole("button", { name: "Start practice", exact: true });
  for (const query of ["slide=outside", "material=hand-notes"]) {
    await page.goto("/quiz?" + query);
    await expect(page.getByText(/unavailable in your class/)).toBeVisible();
    await expect(start).toBeDisabled();
  }
  await expect(pick("Course").locator("option")).toHaveCount(2);
  await pick("Course").selectOption(subject.id);
  await pick("Block").selectOption(block.id);
  await pick("Topic").selectOption("topic:" + topic.id);
  await expect(start).toBeDisabled();
  await expect(pick("Uploaded material").locator("option")).toHaveCount(2);
  expect(requests).not.toContain("/api/quiz-attempts/practice-options/");
  await pick("Uploaded material").selectOption("slide:practice-deck");
  await expect(page.getByText(/Could not check the question bank/)).toBeVisible();
  await expect(start).toBeDisabled();
  wrongBank = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("Test School · Year 1 · Anatomy · Upper limb · Hand · Bones · Saved anatomy deck")).toBeVisible();
  await expect(start).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await start.click();
  await expect(page.getByText("Anatomy · Upper limb · Bones · Saved anatomy deck")).toBeVisible();
  expect(starts).toBe(1);
  expect(requests).not.toContain("/api/quiz-attempts/practice-catalogue/");
});

test("a failed catalogue never falls back to legacy file lists", async ({ page }) => {
  const requests: string[] = [];
  await fixtures(page, async (route, url) => {
    requests.push(url.pathname);
    if (url.pathname === "/api/quiz-attempts/practice-catalogue/") {
      await route.fulfill({ status: 403, json: {} });
      return true;
    }
  });
  await page.goto("/quiz?slide=practice-deck");
  await expect(page.getByText(/Could not load your class materials/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start practice", exact: true })).toBeDisabled();
  expect(requests).not.toContain("/api/slides/");
});

test("device study stage stays with its account and guided cases never request credits", async ({ page }) => {
  const calls: string[] = [];
  await fixtures(page, async (_route, url) => { calls.push(url.pathname); }, deckOnlyProfile);
  await page.goto("/study-path");
  await expect(page.getByText(/saved in this browser only/)).toBeVisible();
  await page.getByRole("radio", { name: "Clinical", exact: true }).check();
  await page.getByRole("radio", { name: /Path & Pharm/ }).check();
  await page.getByRole("radio", { name: "No" }).check();
  await page.getByRole("button", { name: "Save study stage" }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto("/integrated-cases");
  await expect(page.getByRole("heading", { name: "Integrated cases" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Build a case" })).toHaveCount(0);
  await page.getByLabel("Topic from your class slides").fill("Revision topic");
  await page.getByLabel("Microbiology notes").fill("Clue one");
  await expect(page.getByRole("heading", { name: "Revision topic" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Microbiology notes")).toHaveValue("");
  await page.evaluate((user) => sessionStorage.setItem("user", JSON.stringify(user)), { ...deckOnlyProfile, id: 13, user_id: 43 });
  await page.goto("/study-path");
  await expect(page.getByRole("radio", { name: /Path & Pharm/ })).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Integrated cases" })).toHaveCount(0);
  expect(calls).not.toContain("/auth/profile/update/");
  expect(calls).not.toContain("/api/ai/integrated-case/");
});

test("class library shows direct and nested topics together and keeps their paths distinct", async ({ page }) => {
  const direct = { id: sub.id, name: "Surface landmarks", block: block.id, sub_block: null };
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/practice-catalogue/") {
      await route.fulfill({ json: { ...catalogue, topics: [direct, topic] } });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-options/") {
      expect(url.searchParams.get("topic")).toBe(direct.id);
      expect(url.searchParams.has("sub_block")).toBe(false);
      await route.fulfill({ json: { scope_label: "Year 1 · Anatomy · Upper limb · Surface landmarks", available: { medium: 5 } } });
      return true;
    }
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/courses");
  const link = (name: RegExp) => page.getByRole("link", { name });
  await expect(page.getByText("Test School · Year 1")).toBeVisible();
  await expect(link(/Surface landmarks/)).toBeVisible();
  await expect(link(/Hand.*Bones/)).toHaveAttribute("href", "/courses/anatomy/upper/hand/opaque-topic-42");
  await expect(link(/Upper limb.*All files/)).toHaveAttribute("href", "/courses/anatomy/upper");
  await expect(link(/Hand.*All files/)).toHaveAttribute("href", "/courses/anatomy/upper/hand");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const find = page.getByRole("textbox", { name: "Search courses, blocks and topics" });
  await find.fill("BONES anatomy");
  await expect(link(/Surface landmarks/)).toHaveCount(0);
  await expect(link(/Hand.*Bones/)).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.getByLabel("Filter by course").selectOption("physiology");
  await expect(page.getByText("No matching blocks")).toBeVisible();
  await page.getByRole("button", { name: "Show all courses" }).click();
  await link(/Surface landmarks/).click();
  await expect(page.getByRole("heading", { name: "Surface landmarks" })).toBeVisible();
  await link(/Practise this topic/).click();
  await expect(page.getByRole("combobox", { name: "Topic", exact: true })).toHaveValue("topic:hand");
  await expect(page.getByRole("button", { name: "Start practice" })).toBeEnabled();
});

test("class library limits older files to the selected branch and blocks foreign reader links", async ({ page }) => {
  const slide = { ...catalogue.files[0], id: "reader-a", class_group: 1, file_type: "pdf", page_count: 3 };
  const outside = { ...slide, id: "outside", title: "Foreign document", class_group: 2 };
  const files: Record<string, unknown> = {
    "/api/subjects/": [subject, { id: "other", name: "Other school", class_group: 2 }],
    "/api/blocks/": [{ ...block, sub_blocks: [{ ...sub, topics: [topic] }] }],
    "/api/slides/": [slide, outside, { ...slide, id: "mismatch", title: "Wrong topic", topic: "elsewhere" }],
    "/api/materials/": [{ ...outside, material_type: "pdf" }],
    "/api/slides/reader-a/": slide,
    "/api/slides/outside/": outside,
  };
  let foreignContent = 0;
  let lists = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/slides/outside/content/") foreignContent++;
    if (url.pathname === "/api/slides/") lists++;
    if (url.pathname in files) {
      await route.fulfill({ json: files[url.pathname] });
      return true;
    }
    return readerResponse(route, url);
  }, deckOnlyProfile);
  await page.goto("/courses/anatomy/upper/invalid/opaque-topic-42");
  await expect(page.getByText(/section is unavailable in your class/)).toBeVisible();
  expect(lists).toBe(0);
  await page.goto("/courses");
  await expect(page.getByLabel("Filter by course").locator("option")).toHaveCount(2);
  await page.getByRole("link", { name: /Hand.*Bones/ }).click();
  await expect(page.getByRole("heading", { name: "Bones" })).toBeVisible();
  await expect(page.getByText(/Foreign document|Wrong topic/)).toHaveCount(0);
  await page.getByRole("link", { name: /Saved anatomy deck.*Read/ }).click();
  const back = page.getByRole("link", { name: "Back to course materials" });
  await expect(back).toHaveAttribute("href", "/courses/anatomy/upper/hand/opaque-topic-42");
  await back.click();
  await expect(page.getByRole("heading", { name: "Bones" })).toBeVisible();
  await page.goto("/read/anatomy/outside");
  await expect(page.getByText(/no longer available to your class/)).toBeVisible();
  expect(foreignContent).toBe(0);
});

test("class library rejects a catalogue for a different active class", async ({ page }) => {
  await fixtures(page, async (route, url) => {
    if (url.pathname !== "/api/quiz-attempts/practice-catalogue/") return;
    await route.fulfill({ json: { ...catalogue, group: { id: 2, name: "Other school" } } });
    return true;
  });
  await page.goto("/courses");
  await expect(page.getByText(/Could not load your class library/)).toBeVisible();
  await expect(page.getByText(/Other school|Upper limb/)).toHaveCount(0);
});

test("practice history shows the source and repeats through the picker without starting an attempt", async ({ page }) => {
  const label = "Year 1 · Anatomy · Upper limb · Hand · Bones · Tutorial handout";
  const record = {
    id: "new-practice", exam_type: "practice", status: "submitted", subject: subject.id,
    block: block.id, sub_block: sub.id, topic: topic.id, overall_percentage: 80, mcq_score: 4, mcq_total: 5,
    configuration: { scope_label: label, material: "hand-notes", question_source: "missed_questions" },
  };
  let starts = 0;
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/") {
      if (route.request().method() === "POST") starts++;
      await route.fulfill({ json: [record, {
        id: "older", exam_type: "practice", status: "in_progress", subject_name: subject.name,
        block_name: block.name, sub_block_name: sub.name, topic_name: sub.name, slide_name: "Saved anatomy deck",
      }] });
      return true;
    }
    if (url.pathname.endsWith("/new-practice/result/")) {
      await route.fulfill({ json: record });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/practice-options/") {
      expect(url.searchParams.get("material")).toBe("hand-notes");
      expect(url.searchParams.get("question_source")).toBe("missed_questions");
      await route.fulfill({ json: { scope_label: label, available: { medium: 5 } } });
      return true;
    }
  });
  await page.goto("/quiz/history");
  await expect(page.getByRole("heading", { name: label })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Anatomy · Upper limb · Hand · Saved anatomy deck" })).toBeVisible();
  await page.getByRole("link", { name: "View saved result" }).click();
  await expect(page.getByRole("region", { name: "Practice selection" })).toContainText(label);
  await page.getByRole("link", { name: "Practise again" }).click();
  await expect(page.getByRole("heading", { name: "Revisit missed questions" })).toBeVisible();
  await expect(page.getByLabel("Uploaded material")).toHaveValue("material:hand-notes");
  await expect(page.getByRole("button", { name: "Start practice" })).toBeEnabled();
  expect(starts).toBe(0);
});

test("mobile focus mode keeps a timed quiz and answer review beside the current lecture", async ({ page }) => {
  const file = {...catalogue.files[0],id:"reader-a"};
  const question = {id:"q",question_type:"mcq",question_text:"Which option?",option_a:"First",option_b:"Second"};
  let chosen="",submitted=false;
  await fixtures(page, async(route,url)=>{
    const path=url.pathname.replace("/api/quiz-attempts/","");
    const send=async(json:unknown)=>{await route.fulfill({json});return true};
    if(path==="practice-catalogue/")return send({...catalogue,files:[file]});
    if(path==="practice-options/")return send({scope_label:"Anatomy · Hand · Saved anatomy deck",available:{medium:1}});
    if(path===""){
      expect(route.request().postDataJSON()).toMatchObject({slide:"reader-a",is_timed:true,duration_minutes:10,configuration:{mcq_count:1}});
      return send({id:"inline"});
    }
    if(path==="inline/answer/"){chosen=route.request().postDataJSON().selected_option;return send({});}
    if(path==="inline/submit/"){submitted=true;return send({});}
    if(path==="inline/"||path==="inline/result/")return send({
      id:"inline",slide:file.id,exam_type:"practice",is_timed:true,time_remaining_seconds:599,
      status:submitted?"submitted":"in_progress",questions:[submitted?{...question,correct_option:"B",explanation:"Second is correct."}:question],
      responses:chosen?[{question,selected_option:chosen}]:[],overall_percentage:0,
    });
    return readerResponse(route,url);
  });
  await page.setViewportSize({width:360,height:740});
  await page.goto("/read/anatomy/reader-a");
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await expect(button("Quiz")).toHaveCount(0);
  await button("Maximise reader").click();
  await button("Ask Axo").click();
  await expect(button("Explain simply")).toHaveCount(0);
  await button("Quiz").click();
  await button("Choose practice questions").click();
  await page.getByLabel("Number of questions").fill("1");
  await page.getByLabel("Timed practice").check();
  await button("Start practice").click();
  await expect(page.getByRole("timer")).toBeVisible();
  await button("A. First").click();
  await expect(button("Submit quiz")).toBeEnabled();
  await button("Close panel").click();
  await button("Ask Axo").click();
  await button("Submit quiz").click();
  await expect(page.getByText("Second is correct.")).toBeVisible();
  await expect(page).toHaveURL(/read\/anatomy\/reader-a/);
  await button("Close panel").click();
  await button("Exit reading focus").click();
  await expect(page.getByAltText("Page 1",{exact:true})).toBeVisible();
});

test("calendar shows timed activities, opens the selected date and records completion",async({page})=>{
  const row={id:7,title:"Study the hand",activity_type:"read",block:block.id,block_name:block.name,scheduled_date:"2027-01-13",scheduled_time:"19:00:00",estimated_minutes:120,completed:false};
  await page.clock.setFixedTime(new Date(2027,0,13,19,30));
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/schedule/"){await route.fulfill({json:[row]});return true}
    if(url.pathname==="/api/schedule/7/complete/"){await route.fulfill({json:{...row,completed:true}});return true}
  });
  await page.goto("/study-plan");
  await expect(page.getByText("19:00 – 21:00",{exact:false})).toBeVisible();
  await expect(page.getByText("Now",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Mark done"}).click();
  await expect(page.getByText(/1 of 1 done/)).toBeVisible();
  await page.getByRole("button",{name:/14 January 2027/}).click();
  await page.getByRole("button",{name:"Add activity"}).click();
  await expect(page.getByLabel("Date",{exact:true})).toHaveValue("2027-01-14");
});

test("Brain Battle shows the five highest scores on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/battles/91/") {
      await route.fulfill({ json: { id: 91, host: 42 } });
      return true;
    }
  });
  await page.routeWebSocket("ws://127.0.0.1:8600/ws/battle/91/**", (socket) => {
    socket.send(
      JSON.stringify({
        type: "battle_state",
        state: {
          status: "completed",
          current_question_index: 0,
          total_questions: 1,
        },
        participants: [1, 2, 3, 4, 5, 6].map((id) => ({
          id,
          user_name: "Player " + id,
          score: id * 100,
        })),
      }),
    );
  });
  await page.goto("/battles/91");
  await expect(page.getByText("Player 6 wins!")).toBeVisible();
  const scores = page.getByRole("list").filter({ hasText: "600 pts" });
  await expect(scores.getByRole("listitem")).toHaveCount(5);
  await expect(scores.getByRole("listitem").last()).toContainText("200 pts");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("achievement progress and a single reminder for due flashcards survive reload", async ({ page }) => {
  await fixtures(page, async (route, url) => {
    const data: Record<string, unknown> = {
      "/api/learning/notifications/preferences/": { max_per_day: 4, system_enabled: true, flashcards_enabled: true, quiet_hours_start: 0, quiet_hours_end: 0 },
      "/api/learning/gamification/profile/": { xp: 120, current_streak: 5, longest_streak: 7 },
      "/api/flashcards/stats/": { due_today: 3 }
    }
    if (url.pathname in data) {
      await route.fulfill({ json: data[url.pathname] })
      return true
    }
  })
  await page.goto("/achievements")
  await expect(page.getByText("30 XP to Regular learner")).toBeVisible()
  await expect(page.getByText("3 flashcards are due today").first()).toBeVisible()
  await page.reload()
  await expect(page.getByText("30 XP to Regular learner")).toBeVisible()
  await page.waitForLoadState("networkidle")
  await expect(page.getByText("3 flashcards are due today")).toHaveCount(0)
})

test("the last slide opens practice with this lecture selected", async ({ page }) => {
  await page.setViewportSize({width: 320, height: 800});
  await fixtures(page, readerResponse);
  await page.goto("/read/anatomy/reader-a");
  const nav=page.getByRole("navigation",{name:"Page navigation"});
  const practise=nav.getByRole("link",{name:"Practise this lecture"});
  await nav.getByRole("button",{name:"Next"}).click();
  await expect(practise).toHaveCount(0);
  await nav.getByRole("button",{name:"Next"}).click();
  await expect(practise).toBeVisible();
  await nav.getByRole("button",{name:"Previous"}).click();
  await expect(practise).toHaveCount(0);
  await nav.getByRole("button",{name:"Next"}).click();
  await practise.click();
  await expect(page).toHaveURL(/quiz\?slide=reader-a$/);
});

test("study home prioritises a permitted lecture, streak and due flashcards", async ({page})=>{
  await page.setViewportSize({width:320,height:800});
  await fixtures(page,async(route,url)=>{
    const data: Record<string, unknown> = {
      "/api/learning/dashboard/snapshot/":{credits:{remaining:12},xp:110,streak:7,cards_due:4},
      "/api/progress/recent/":[
        {slide:"other",completed:false,total_pages:8,current_page:5,last_accessed:"2026-11-10"},
        {slide:"reader-a",completed:false,total_pages:3,current_page:2,last_accessed:"2026-11-09"}
      ],
      "/api/slides/other/":{id:"other",title:"Another class",class_group:2,subject:"anatomy"}
    }
    if(url.pathname in data){await route.fulfill({json:data[url.pathname]});return true}
    return readerResponse(route,url)
  })
  await page.goto("/dashboard")
  const start=page.getByRole("region",{name:"Study now"})
  await expect(start.getByText("Lecture reader-a")).toBeVisible()
  await expect(start.getByText("Page 2 of 3")).toBeVisible()
  await expect(start.getByText("7-day streak")).toBeVisible()
  await expect(start.getByText("4 due today")).toBeVisible()
  await expect(start.getByText(/AI credits|Another class/)).toHaveCount(0)
  await expect(start.getByRole("link",{name:"Continue reading"})).toHaveAttribute("href","/read/anatomy/reader-a")
  await expect(page.getByRole("region",{name:"Your study day"}).getByRole("region",{name:"Daily agenda"})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test("community keeps attachments in class, supports replies and surfaces global resources separately",async({page})=>{
  await page.setViewportSize({width:360,height:840})
  const paid={...profile,is_premium:true,subscription_tier:"premium"}
  const row={id:14,post_type:"question",user:77,user_name:"Amina",content:"Can anyone explain the hand diagram?",likes_count:0,comments_count:0,comments:[],created_at:"2026-09-23T19:00:00Z"}
  let posted:any
  let audience=""
  await fixtures(page,async(route,url)=>{
    const root=url.pathname
    if(root==="/api/slides/"){
      await route.fulfill({json:[{class_group:1,id:"reader-a",subject:"anatomy",title:"Hand anatomy"},{class_group:2,id:"other",title:"Foreign slide",subject:"anatomy"}]})
    }else if(root==="/api/community/14/like/"){
      await route.fulfill({json:{liked:true,likes_count:1}})
    }else if(root==="/api/community/14/comment/"){
      await route.fulfill({json:{id:3,user:42,user_name:"Test",content:route.request().postDataJSON().content,created_at:row.created_at}})
    }else if(root==="/api/community/"||root==="/api/student/global"){
      const global=root.includes("global")
      if(route.request().method()==="POST"){
        posted=route.request().postDataJSON();audience=root
        await route.fulfill({json:{...row,...posted,id:19,user:42,user_name:"Test",is_global:global,slide_title:posted.slide?"Hand anatomy":null,slide_subject:posted.slide?"anatomy":null}})
      }else await route.fulfill({json:global?{page:0,posts:[{...row,id:33,is_global:true,content:"What study groups are available across schools?"}]}:[row]})
    }else return readerResponse(route,url)
    return true
  },paid)
  await page.goto("/community")
  const thread=page.getByRole("article",{name:"Question by Amina"})
  await thread.getByRole("button",{name:"Like",exact:true}).click()
  await expect(thread.getByRole("button",{name:"Unlike"})).toBeVisible()
  await thread.getByRole("button",{name:"Reply"}).click()
  await thread.getByLabel("Write a reply").fill("Page two has a labelled drawing.")
  await thread.getByLabel("Send reply").click()
  await expect(thread.getByText("Page two has a labelled drawing.")).toBeVisible()
  await thread.getByLabel("Bookmark post").click()
  await page.getByRole("button",{name:"Saved",exact:true}).click()
  await expect(thread).toBeVisible()
  await page.getByRole("button",{name:"Share material"}).click()
  await page.getByLabel("Post text").fill("Here is the diagram.")
  await page.getByLabel("Attach a class file").selectOption("reader-a")
  await expect(page.getByText("Foreign slide")).toHaveCount(0)
  await page.getByRole("button",{name:"Post to my class"}).click()
  await expect(page.getByRole("link",{name:/Hand anatomy/})).toHaveAttribute("href","/read/anatomy/reader-a")
  expect(posted.slide).toBe("reader-a")
  await page.getByRole("link",{name:"Global",exact:true}).click()
  await expect(page.getByText("Discussions across medical schools")).toBeVisible()
  await expect(page.getByText("Here is the diagram.")).toHaveCount(0)
  await page.getByRole("button",{name:"Share material"}).click()
  await expect(page.getByLabel("Attach a class file")).toHaveCount(0)
  await page.getByLabel("Post text").fill("A useful revision guide.")
  await page.getByLabel("Public study link").fill("https://example.org/revision")
  await page.getByRole("button",{name:"Post to Global"}).click()
  await expect(page.getByRole("link",{name:/example.org/})).toHaveAttribute("href","https://example.org/revision")
  expect(audience).toBe("/api/student/global")
  expect(posted.slide).toBeUndefined()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test("a missing global API cannot send a post to the class endpoint",async({page})=>{
  let fallback=false
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/student/global"){await route.fulfill({status:404,json:{}});return true}
    if(url.pathname==="/api/community/")fallback=true
  })
  await page.goto("/community?feed=global")
  await expect(page.getByText("Couldn’t reach Global")).toBeVisible()
  await expect(page.getByLabel("Post text")).toHaveCount(0)
  expect(fallback).toBe(false)
})

function personalPdf(){
  const stream="BT /F1 14 Tf 20 720 Td (First revision session covers lecture materials.) Tj ET";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  let pdf="%PDF-1.4\n", index="xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((obj,i)=>{
    index+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
    pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";
  });
  return Buffer.from(pdf+index+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF");
}

test("personal study works before joining, survives the join and stays out of another account", async ({page})=>{
  await page.setViewportSize({width:360,height:820});
  let student={...profile,class_role:"student",class_group:null as number|null,class_code:null as string|null};
  let joined=false;
  const writes:string[]=[];
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/auth/profile/"){await route.fulfill({json:student});return true;}
    if(url.pathname==="/auth/class/join/"){
      student={...student,class_group:1,class_code:"123456"};joined=true;
      await route.fulfill({json:{message:"Joined"}});return true;
    }
    if(url.pathname==="/auth/class/my-class/"){
      await route.fulfill({json:{id:1,set_name:"Year 1",class_heads:[],school_name:"Emby School",member_count:2}});return true;
    }
    if(url.pathname.startsWith("/api/ai/chat/")) writes.push(url.pathname);
    if(route.request().method()!=="GET"&&/^\/api\/(decks|slides|personal-documents)/.test(url.pathname))writes.push(url.pathname);
  },student as typeof profile);
  await page.goto("/courses");
  await expect(page.getByText("Saved in this browser.")).toBeVisible();
  const input=page.getByLabel("Personal document",{exact:true});
  await input.setInputFiles({name:"Solo lecture.pdf",mimeType:"application/pdf",buffer:personalPdf()});
  await expect(page.getByRole("heading",{name:"Solo lecture",exact:true})).toBeVisible();
  const path=page.url();
  await expect(page.locator("canvas[aria-label='Page 1']")).toBeVisible();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  const question=page.getByLabel("Question for Axo");
  await question.fill("What does the revision session cover?");
  await question.press("Enter");
  await expect(page.getByRole("log",{name:"Conversation with Axo"})).toContainText("First revision session covers lecture materials.");
  await page.keyboard.press("Escape");
  expect(writes).toEqual([]);
  await page.getByRole("button",{name:"Practise this document"}).click();
  await page.getByRole("button",{name:/Generate questions/}).click();
  await page.getByLabel("Missing term").fill("materials");
  await page.getByRole("button",{name:"Check answer"}).click();
  await expect(page.getByText("Correct · materials")).toBeVisible();
  await page.getByRole("button",{name:"See results"}).click();
  await page.getByRole("button",{name:"Flashcards",exact:true}).click();
  await page.getByRole("button",{name:/Generate flashcards/}).click();
  await page.getByRole("button",{name:"Reveal answer"}).click();
  await page.getByRole("button",{name:"I knew it"}).click();
  await expect(page.getByText("1 of 1 remembered")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading",{name:"Solo lecture",exact:true})).toBeVisible();
  await page.goto("/class");
  await page.getByLabel("Class code",{exact:true}).fill("123456");
  await page.getByRole("button",{name:"Join class",exact:true}).click();
  await expect(page.getByText("2 class members")).toBeVisible();
  expect(joined).toBe(true);
  await page.goto("/decks");
  await expect(page.getByText("Solo lecture",{exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Class documents"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Upload to class"})).toHaveCount(0);
  expect(writes).toEqual([]);
  student={...student,id:100,user_id:500};
  await page.evaluate(user=>sessionStorage.setItem('user',JSON.stringify(user)),student);
  await page.goto(path);
  await expect(page.getByText(/document isn’t available/)).toBeVisible();
  await expect(page.getByText("Solo lecture")).toHaveCount(0);
});

test("student onboarding can finish with no class code",async({page})=>{
 let submitted=false,validated=false;
 const solo={...profile,class_role:"student",onboarding_completed:false,class_group:null,class_code:null};
 await fixtures(page,async(route,url)=>{
  if(url.pathname==="/auth/class/validate-code/") validated=true;
  if(url.pathname==="/auth/onboarding/submit/"){
    const data=route.request().postDataJSON();
    expect(data).not.toHaveProperty("class_code");
    expect(data.class_role).toBe("student");submitted=true;
    await route.fulfill({json:{user:{...solo,...data,onboarding_completed:true}}});return true;
  }
 },solo as unknown as typeof profile);
 await page.goto("/onboarding");
 await page.getByRole("button",{name:/^Student/}).click();
 const next=page.getByRole("button",{name:"Continue",exact:true});
 await next.click();
 await page.getByLabel("School Name").fill("School");
 await page.getByLabel("Set Name").fill("Year 3");
 await next.click();
 await page.getByRole("radio",{name:"Clinical",exact:true}).check();
 await page.getByRole("radio",{name:/Oby, Gynae/}).check();
 await page.getByRole("radio",{name:"No",exact:true}).check();
 await next.click();
 await page.getByRole("button",{name:"Complete Setup"}).click();
 await expect(page).toHaveURL(/dashboard/);
 expect(submitted).toBe(true);
 expect(validated).toBe(false);
});

test("Axo moves above phone navigation, offers free app help and opens a book on refresh", async ({ page }) => {
  await page.setViewportSize({width:320,height:660});
  const requests:string[]=[];
  await fixtures(page, async (route,url) => {
    if(url.pathname.startsWith("/api/ai/chat/")) {
      requests.push(route.request().method());
      await route.fulfill({json:{messages:[]}});
      return true;
    }
  });
  await page.goto("/courses");
  const axo=page.getByRole("button",{name:"Ask Axo",exact:true});
  await expect(axo.locator('[data-axo-motion="wake"]')).toBeVisible();
  await expect(page.locator("header [data-axo-launcher]")).toHaveCount(0);
  const rect=(await axo.boundingBox())!;
  const nav=(await page.getByRole("navigation",{name:"Primary",exact:true}).boundingBox())!;
  expect(rect.y+rect.height).toBeLessThan(nav.y);
  await page.mouse.move(rect.x+18,rect.y+18);
  await page.mouse.down();
  await page.mouse.move(50,165,{steps:5});
  await page.mouse.up();
  await expect(page.getByRole("dialog",{name:"Ask Axo"})).toHaveCount(0);
  await expect.poll(async()=> (await axo.boundingBox())!.x).toBeLessThan(70);
  await axo.click();
  const dialog=page.getByRole("dialog",{name:"Ask Axo"});
  const question=dialog.getByLabel("Question for Axo");
  await question.fill("How do I add my own slides?");
  await question.press("Enter");
  await expect(dialog.getByRole("link",{name:"Open Documents"})).toHaveAttribute("href","/decks");
  await question.fill("How do I join my class?");
  await question.press("Enter");
  await expect(dialog.getByRole("link",{name:"Open My class"})).toHaveAttribute("href","/class");
  expect(requests).toEqual(["GET"]);
  await page.keyboard.press("Escape");
  await expect(axo).toBeFocused();
  await page.reload();
  const book=axo.locator('[data-axo-motion="book"]');
  await expect(book).toBeVisible();
  await page.emulateMedia({reducedMotion:"reduce"});
  await expect.poll(()=>book.evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0);
});

test("Axo formats saved and live replies without running model HTML or altering student text",async({page})=>{
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/ai/chat/history/"){
      await route.fulfill({json:{messages:[{role:"assistant",content:"**Saved answer**\n\n* One\n* Two"}]}});
      return true;
    }
    if(url.pathname==="/api/ai/chat/"){
      expect(route.request().postDataJSON()).toEqual({scope:"library",message:"What is **3 * 4**?"});
      await route.fulfill({json:{response:"### **Result**\n3 * 4 = 12 [1].\n\n** stray **\n\n<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))"}});
      return true;
    }
  });
  await page.goto("/courses");
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  const log=page.getByRole("log",{name:"Conversation with Axo"});
  await expect(log.locator("strong")).toHaveText("Saved answer");
  await expect(log.locator("li")).toHaveText(["One","Two"]);
  const question=page.getByLabel("Question for Axo");
  await question.fill("What is **3 * 4**?");
  await question.press("Enter");
  await expect(log.getByText("What is **3 * 4**?",{exact:true})).toBeVisible();
  await expect(log).toContainText("3 × 4 = 12 [1].");
  await expect(log.locator("strong").last()).toHaveText("Result");
  await expect(log.locator("a,img,script")).toHaveCount(0);
  await expect(log).not.toContainText("** stray **");
});

test("Axo opens the current page conversation on mobile and keeps app help out of slide history", async ({page})=>{
  await page.setViewportSize({width:375,height:812});
  const sent:unknown[]=[];
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/ai/chat/"){
      sent.push(route.request().postDataJSON());
      await route.fulfill({json:{response:"**Read** the diagram [Page 1]."}});
      return true;
    }
    return readerResponse(route,url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  const input=page.getByLabel("Ask Axo about this slide");
  await input.fill("Where do I find my study plan?");
  await input.press("Enter");
  await expect(page.getByRole("link",{name:"Open Study plan"})).toHaveAttribute("href","/study-plan");
  expect(sent).toHaveLength(0);
  await input.fill("Explain this diagram");
  await input.press("Enter");
  await expect(page.getByLabel("Study tools").locator("strong").filter({hasText:/^Read$/})).toBeVisible();
  expect(sent).toEqual([{slide_id:"reader-a",message:"Explain this diagram",page_number:1,conversation_history:[]}]);
});

test("Axo uses installed local AI only for grounded personal answers, with a no-download fallback", async ({page})=>{
  const student={...profile,class_role:"student",class_group:null,class_code:null};
  const chatRequests:string[]=[];
  await fixtures(page,async (route,url)=>{
    if(url.pathname.startsWith("/api/ai/chat/"))chatRequests.push(url.pathname);
    if(url.pathname==="/auth/profile/"){
      await route.fulfill({json:student});return true;
    }
  },student as unknown as typeof profile);
  await page.addInitScript(()=>{
    let calls=0;
    Object.defineProperty(window,"LanguageModel",{configurable:true,value:{
      availability:async()=>++calls<3?"available":"downloadable",
      create:async()=>({
        prompt:async(value:string)=>{
          const {evidence}=JSON.parse(value);
          if(!evidence.includes("First revision session covers lecture materials."))return "INSUFFICIENT";
          return calls===1?"Your first session covers **lecture materials** [Page 1].":"Unsupported claim [Page 99].";
        },
        destroy:()=>document.body.dataset.destroyed=String(calls)
      })
    }});
  });
  await page.goto("/courses");
  await page.getByLabel("Personal document",{exact:true}).setInputFiles({name:"Lecture.pdf",mimeType:"application/pdf",buffer:personalPdf()});
  await expect(page.locator("canvas[aria-label='Page 1']")).toBeVisible();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  const log=page.getByRole("log",{name:"Conversation with Axo"});
  const question=page.getByLabel("Question for Axo");
  for(const prompt of ["Explain this page","Summarise this slide","Summarise page 1","Show me the text on this page"]){
    await question.fill(prompt);
    await question.press("Enter");
    await expect(log.getByText(prompt,{exact:true})).toBeVisible();
  }
  await expect(log.locator("strong")).toHaveText("lecture materials");
  await expect(log.getByText("Check the original text")).toBeVisible();
  await expect(log).not.toContainText("Unsupported claim");
  await expect(log.getByText(/First revision session covers lecture materials/)).toHaveCount(4);
  await expect(page.locator("body")).toHaveAttribute("data-destroyed","2");
  expect(chatRequests).toEqual([]);
});

test("mobile readers have a single launcher that can rest at either edge", async ({page})=>{
 await page.setViewportSize({width:360,height:780});
 await fixtures(page,readerResponse);
 await page.goto("/read/anatomy/reader-a");
 await expect(page.getByAltText("Page 1",{exact:true})).toBeVisible();
 const button=page.getByRole("button",{name:"Ask Axo",exact:true});
 await expect(button).toHaveCount(1);
 await expect(page.getByRole("button",{name:"Show Axo panel"})).toHaveCount(0);
 for(const edge of [0,359]){
   const rect=(await button.boundingBox())!;
   await page.mouse.move(rect.x+25,rect.y+25);
   await page.mouse.down();
   await page.mouse.move(edge,290,{steps:8});
   await page.mouse.up();
   await expect.poll(async()=>Math.round((await button.boundingBox())!.x)).toBe(edge?332:-28);
   await page.mouse.click(edge?345:15,290);
   await expect(button).not.toHaveAttribute("data-axo-dock",/.+/);
   await expect(page.getByRole("complementary",{name:"Study tools"})).toHaveCount(0);
   await page.waitForTimeout(250);
 }
 await page.getByRole("button",{name:"More",exact:true}).click();
 await expect(page.getByRole("dialog").getByRole("link",{name:/^(Profile|Search|Settings)$/})).toHaveCount(0);
});

test("study habits persist, reminders require opt-in and interests lead Global without a class",async({page})=>{
  await page.setViewportSize({width:320,height:820})
  const solo={...profile,class_role:"student",class_group:null,class_code:null,school:null}
  let habits:any={}
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/student/habits"){
      if(route.request().method()==="PUT")habits=route.request().postDataJSON()
      await route.fulfill({json:habits});return true
    }
    if(url.pathname==="/api/student/global"){
      await route.fulfill({json:{posts:[],page:0}});return true
    }
  },solo as unknown as typeof profile)
  await page.goto("/settings#study")
  await page.getByRole("button",{name:"25 min",exact:true}).click()
  await page.getByRole("button",{name:"I forget what I read"}).click()
  await page.getByRole("button",{name:"Music",exact:true}).click()
  await page.getByRole("button",{name:"Often",exact:true}).click()
  await expect(page.getByLabel("First reminder")).toHaveCount(0)
  await page.getByRole("button",{name:"Yes, remind me"}).click()
  await page.getByLabel("First reminder").fill("20:00")
  await expect(page.getByText(/20:00, 20:30, 21:30/)).toBeVisible()
  await page.getByRole("button",{name:"Save study preferences"}).click()
  await expect(page.getByText("Study preferences saved.")).toBeVisible()
  expect(habits).toMatchObject({minutes:25,challenge:"retaining",interests:["music"],reminders:"yes"})
  await page.reload()
  await expect(page.getByLabel("First reminder")).toHaveValue("20:00")
  await expect(page.getByText("Add to calendar")).toBeVisible()
  await page.getByLabel("Remind me again if I haven’t started").uncheck()
  await expect(page.getByText(/20:00, 20:30, 21:30/)).toHaveCount(0)
  await page.getByRole("button",{name:"Save study preferences"}).click()
  await expect(page.getByText("Study preferences saved.")).toBeVisible()
  expect(habits.followUps).toBe(false)
  await page.reload()
  await expect(page.getByLabel("Remind me again if I haven’t started")).not.toBeChecked()
  await page.goto("/community")
  await expect(page.getByLabel("Interest groups").getByRole("button").nth(1)).toHaveText("Music")
  await expect(page.getByText("Discussions across medical schools")).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
test("medical questions are separate from slide chat and link only the indexed papers",async({page})=>{
  const sent:unknown[]=[]
  await page.setViewportSize({width:360,height:780})
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/student/medicine"){
      sent.push(route.request().postDataJSON())
      await route.fulfill({json:{answer:"Read the **review** [1].",sources:[{id:"1234",title:"Test review",year:"2024",passages:["The researchers compared two study groups."]}]}})
      return true
    }
    if(url.pathname==="/api/ai/chat/")sent.push("slide")
    return readerResponse(route,url)
  })
  await page.goto("/read/anatomy/reader-a")
  await expect(page.getByAltText("Page 1",{exact:true})).toBeVisible()
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click()
  await page.getByLabel("Ask Axo about this slide").fill("Private notes")
  await page.getByRole("button",{name:"Medicine & surgery"}).click()
  await page.getByLabel("Medical study question").fill("Explain appendicitis")
  await page.getByLabel("Ask medical question").click()
  await expect(page.getByRole("link",{name:/Test review/})).toHaveAttribute("href","https://pubmed.ncbi.nlm.nih.gov/1234/")
  await page.getByText("Read the source text [1]", {exact:true}).click()
  await expect(page.getByText("The researchers compared two study groups.")).toBeVisible()
  await page.getByRole("button",{name:"This slide",exact:true}).click()
  await expect(page.getByLabel("Ask Axo about this slide")).toHaveValue("Private notes")
  await page.getByRole("button",{name:"Medicine & surgery"}).click()
  await expect(page.getByText("The researchers compared two study groups.")).toBeVisible()
  expect(sent).toEqual([{question:"Explain appendicitis"}])
})
test("phone widget previews the schedule, shares flashcards only by choice and can be revoked",async({page})=>{
  let reads=0,active=false
  await page.setViewportSize({width:340,height:800})
  await fixtures(page,async(route,url)=>{
    if(url.pathname==="/api/student/widget"){
      const method=route.request().method()
      if(method==="POST")active=!!route.request().postDataJSON().snapshot.flashcard
      if(method==="DELETE")active=false
      await route.fulfill({json:{code:active?"example":null,showFact:active}});return true
    }
    if(url.pathname==="/api/schedule/"){
      const next=new Date(Date.now()+86400000).toISOString().slice(0,10)
      await route.fulfill({json:[{title:"Review last lecture",scheduled_date:next,scheduled_time:"16:00",estimated_minutes:30}]});return true
    }
    if(url.pathname==="/api/flashcards/due/"){
      reads++
      await route.fulfill({json:[{user:42,front:"Flashcard question",back:"Sample answer"}]});return true
    }
  })
  await page.goto("/widgets")
  await expect(page.getByText("Review last lecture")).toBeVisible()
  expect(reads).toBe(0)
  await page.getByLabel(/Include a flashcard/).check()
  await expect(page.getByText("Sample answer")).toBeVisible()
  await page.getByRole("button",{name:"Create private link"}).click()
  await expect(page.getByLabel("Private widget link")).toHaveValue(/\/w\/example$/)
  await page.getByRole("button",{name:"Turn off this link"}).click()
  await expect(page.getByLabel("Private widget link")).toHaveCount(0)
  expect(active).toBeFalsy()
})

test("Reading skips follow-ups and in-app reminders resume once the next day", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 706 });
  const at = (d: number, m: number) =>
    page.evaluate(
      ([day, minute]) => new Date(2026, 11, day, 20, minute, 10).getTime(),
      [d, m],
    );
  await page.clock.setFixedTime(await at(3, 0));
  await fixtures(page, async (r, url) => {
    if (url.pathname === "/api/student/habits") {
      await r.fulfill({
        json: {
          reminders: "yes",
          time: "20:00",
          delay: "often",
          challenge: "retaining",
          minutes: 25,
          interests: ["music"],
        },
      });
      return true;
    }
    return readerResponse(r, url);
  });
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("emby:study:42:studied")),
    )
    .toBeTruthy();
  await expect(page.getByText("Time to study", { exact: true })).toHaveCount(0);
  await page.clock.setFixedTime(await at(3, 30));
  await page.goto("/settings#study");
  await expect(page.getByLabel("First reminder")).toHaveValue("20:00");
  await expect(page.getByText("Time to study", { exact: true })).toHaveCount(0);
  await page.clock.setFixedTime(await at(4, 0));
  await page.reload();
  await expect(
    page.getByText("Time to study", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Review flashcards", exact: true }).first(),
  ).toHaveAttribute("href", "/flashcards");
  await page.reload();
  await expect(page.getByLabel("First reminder")).toHaveValue("20:00");
  await expect(page.getByText("Time to study", { exact: true })).toHaveCount(0);
});
test("My posts finds older Global posts for a selected interest on small phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 706 });
  let searched = false;
  const post = {
    user: 11,
    user_name: "Kay",
    post_type: "question",
    comments: [],
    is_global: true,
    likes_count: 0,
    comments_count: 0,
    created_at: new Date().toISOString(),
  };
  await fixtures(page, async (r, url) => {
    if (url.pathname === "/api/student/global") {
      const earlier = url.searchParams.get("page") === "0";
      if (earlier) searched = true;
      await r.fulfill({
        json: earlier
          ? {
              page: 0,
              firstId: 1,
              posts: [
                {
                  ...post,
                  id: 1,
                  user_name: "Test Uploader",
                  user: 42,
                  topic: "music",
                  content: "My music post",
                },
                { ...post, id: 2, topic: "music", content: "Old music post" },
              ],
            }
          : {
              page: 1,
              firstId: 51,
              posts: [
                { ...post, id: 51, topic: "books", content: "Book post" },
              ],
            },
      });
      return true;
    }
  });
  await page.goto("/community?feed=global");
  await expect(
    page.getByRole("article").getByText("Book post", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show all groups" }).click();
  await page.getByRole("button", { name: "Music", exact: true }).click();
  await expect(
    page.getByRole("article").getByText("Old music post", { exact: true }),
  ).toBeVisible();
  expect(searched).toBe(true);
  await page.getByRole("button", { name: "More filters", exact: true }).click();
  await page.getByRole("button", { name: "My posts", exact: true }).click();
  await expect(
    page.getByRole("article").getByText("My music post", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("article").getByText("Old music post", { exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("study, class and account screens keep the same page margins on phones, tablets and desktops", async ({ page }) => {
  test.setTimeout(150000);
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/student/global") {
      await route.fulfill({ json: { posts: [], page: 0 } });
      return true;
    }
  }, { ...profile, class_role: "class_head", class_head_verified: true });
  for (const path of [
    "/courses", "/quiz", "/flashcards", "/decks", "/community?feed=global",
    "/settings", "/class/announcements", "/class/exams", "/quiz/mock", "/quiz/history",
  ]) {
    await test.step(path, async () => {
      await page.goto(path);
      const header = page.locator("#main-content .workspace-header");
      await expect(header.getByRole("heading", { level: 1 })).toBeVisible();
      if (path === "/quiz/mock") await expect(page.getByLabel("Exam scope")).toBeVisible();
      for (const width of [1366, 768, 320]) {
        await page.setViewportSize({ width, height: 850 });
        if (path === "/class/exams") {
          await expect(page.locator('nav[aria-label="Class sections"] [aria-current="page"]')).toBeInViewport({ ratio: 1 });
        }
        const inset = width === 320 ? 16 : 24;
        await expect.poll(() => header.evaluate((element) => {
          const main = document.getElementById("main-content")!;
          const bounds = element.getBoundingClientRect();
          const left = bounds.left - main.getBoundingClientRect().left;
          return {
            left: Math.round(left),
            right: Math.round(main.clientWidth - left - bounds.width),
            fits: main.scrollWidth <= main.clientWidth && document.documentElement.scrollWidth <= window.innerWidth,
            clipped: element.scrollWidth > element.clientWidth,
          };
        }), { message: `${path} at ${width}px` }).toEqual({
          left: inset, right: inset, fits: true, clipped: false,
        });
      }
    });
  }
  await expect(page.getByRole("link", { name: "Back to practice", exact: true })).toHaveAttribute("href", "/quiz");
});

test("Axo and the dashboard follow the same student's choices on a small phone", async ({page}) => {
  await page.setViewportSize({width:320,height:706});
  const habits = {challenge:"retaining", minutes:25, delay:"often", time:"18:00", interests:[]};
  const sent: Record<string,string>[] = [];
  await fixtures(page, async (route,url)=>{
    if (url.pathname==="/api/student/habits") {
      await route.fulfill({json:habits});
      return true;
    }
    if (url.pathname==="/api/learning/dashboard/snapshot/") {
      await route.fulfill({json:{cards_due:4,streak:1}});
      return true;
    }
    if (url.pathname==="/api/student/medicine") {
      const body=route.request().postDataJSON();
      sent.push(body);
      await route.fulfill({json:body.previous ? {kind:"empty",answer:null,sources:[]} : {
        kind:"note",answer:"An isolated revision note [1].",recall:"What can you recall?",
        sources:[{id:"note-2",title:"Anatomy reference",url:"https://www.ncbi.nlm.nih.gov/books/NBK448084/"}]
      }});
      return true;
    }
    return readerResponse(route,url);
  });
  await page.goto("/dashboard");
  const plan=page.getByRole("region",{name:"Suggested session"});
  await expect(plan.getByText("Your next 25 minutes")).toBeVisible();
  await expect(plan.getByText("3 min",{exact:true})).toBeVisible();
  await expect(plan.getByRole("link",{name:"Review due cards"})).toHaveAttribute("href","/flashcards/study");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.goto("/read/anatomy/reader-a");
  await expect(page.getByAltText("Page 1",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Ask Axo",exact:true}).click();
  await page.getByRole("button",{name:"Medicine & surgery"}).click();
  const style=page.getByLabel("Answer style");
  await expect(style.locator("option:checked")).toHaveText("Auto · Recall practice");
  const question="What does the median nerve supply?";
  await page.getByRole("button",{name:question}).click();
  await page.getByLabel("Ask medical question").click();
  await expect(page.getByText("What can you recall?")).toBeVisible();
  await expect(page.getByText(/An isolated revision note/)).toHaveCount(0);
  await page.getByRole("button",{name:"Show answer"}).click();
  await expect(page.getByText(/An isolated revision note/)).toBeVisible();
  await style.selectOption("brief");
  await page.getByRole("button",{name:"Ask a follow-up"}).click();
  await page.getByLabel("Medical study question").fill("What about its branches?");
  await page.getByLabel("Ask medical question").click();
  await expect(page.getByText(/I couldn’t find a matching reference/)).toBeVisible();
  expect(sent).toEqual([{question,format:"recall"},{question:"What about its branches?",previous:question,format:"brief"}]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button",{name:"Clear",exact:true}).click();
  await expect(page.getByRole("button",{name:question})).toBeVisible();
  await expect(page.getByText("Earlier questions in this chat")).toHaveCount(0);
});

test("solo curriculum, upload and AI study sets work without class permissions on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const solo = {
    ...profile,
    class_group: null,
    class_code: null,
    class_role: "student",
    personal_documents: true,
    personal_study: true,
  };
  const file = {
    id: "ae689310-2e9b-4aac-b717-1222c1d6bfe1",
    title: "Solo lecture",
    pages: 1,
    page: 1,
    file_type: "pdf",
    section: "2",
    size: 100,
    updated: "2026-10-10",
  };
  const sections: {
    id: string;
    name: string;
    kind: string;
    parent: string | null;
  }[] = [];
  const actions: string[] = [];
  let uploaded = false;
  const study: Record<string, unknown> = {};
  const root = "/api/personal-documents/";
  await fixtures(
    page,
    async (route, url) => {
      const req = route.request();
      const answer = async (json: unknown) => {
        await route.fulfill({ json });
        return true;
      };
      if (url.pathname === "/api/ai/chat/") {
        expect(req.postDataJSON()).toEqual({
          scope: "personal",
          message: "Explain chambers",
        });
        return answer({
          response: "From your personal slides [1].",
          sources: [{ title: "Solo lecture", page: 1, citation: 1 }],
        });
      }
      if (url.pathname === "/api/personal-curriculum/") {
        if (req.method() === "GET") return answer(sections);
        const row = { ...req.postDataJSON(), id: String(sections.length + 1) };
        sections.push(row);
        return answer(row);
      }
      if (url.pathname === root) {
        if (req.method() === "GET") return answer(uploaded ? [file] : []);
        expect(req.postData()).toContain('name="section"\r\n\r\n2');
        uploaded = true;
        return answer(file);
      }
      if (url.pathname === root + file.id + "/") {
        await route.fulfill({
          contentType: "application/pdf",
          body: personalPdf(),
        });
        return true;
      }
      if (url.pathname === root + file.id + "/study/") {
        if (req.method() === "GET")
          return answer({
            index: { status: "complete" },
            ready: true,
            summary: { total_pages: 1 },
            pages: ["The labelled arrow points to the second chamber."],
            study,
          });
        const body = req.postDataJSON();
        const action = body.action;
        actions.push(action);
        if (action === "chat") {
          expect(body.page).toBe(1);
          return answer({
            response: "The arrow points to the second chamber [Page 1].",
          });
        }
        if (action === "review") return answer({});
        if (action === "resources") {
          study.resources = {
            books: [{ title: "Lecture handbook" }],
            videos: [{ title: "Chamber diagrams", query: "chamber diagrams" }],
          };
          return answer({ study });
        }
        const items = [
          {
            page: 1,
            id: -42,
            question: "Where does the arrow point?",
            answer: "Second",
            quote: "The labelled arrow points to the second chamber.",
            options:
              action === "quiz" ? ["First", "Second", "Third", "Fourth"] : [],
          },
        ];
        study[action] = items;
        return answer({ study, items });
      }
    },
    solo as unknown as typeof profile,
  );
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/dashboard");
  await expect(button("Upload")).toBeInViewport();
  await page.getByRole("link", { name: "My curriculum" }).click();
  for (const [kind, name] of [
    ["subject", "Anatomy"],
    ["block", "Thorax"],
  ]) {
    await button("Add " + kind).click();
    await page.getByLabel(new RegExp(kind + " name", "i")).fill(name);
    await button("Save").click();
    await expect(page.getByLabel("My curriculum", { exact: true })).toHaveValue(
      kind === "subject" ? "1" : "2",
    );
  }
  expect(sections[1].parent).toBe("1");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await page
    .getByLabel("Personal document", { exact: true })
    .setInputFiles({
      name: "Solo lecture.pdf",
      mimeType: "application/pdf",
      buffer: personalPdf(),
    });
  await expect(page.getByText("Text Axo can read on this page")).toBeVisible();
  await button("Ask Axo").click();
  await page.getByLabel("Question for Axo").fill("Explain the arrow");
  await button("Send question").click();
  await expect(
    page.getByRole("log", { name: "Conversation with Axo" }),
  ).toContainText("The arrow points to the second chamber");
  await page.keyboard.press("Escape");
  await button("Books").click();
  await button("Suggest books and videos").click();
  await expect(page.getByText("Lecture handbook")).toBeVisible();
  await button("Videos").click();
  await expect(
    page.getByRole("link", { name: "Search YouTube" }),
  ).toHaveAttribute("href", /results\?search_query=chamber%20diagrams/);
  await button("Practice").click();
  await button("Generate questions").click();
  await button("Second").click();
  await button("See results").click();
  await expect(page.getByText("1 of 1 correct")).toBeVisible();
  await button("Flashcards").click();
  await button("Generate flashcards").click();
  await button("Reveal answer").click();
  await button("I knew it").click();
  await expect(page.getByText("1 of 1 remembered")).toBeVisible();
  expect(actions).toEqual([
    "chat",
    "resources",
    "quiz",
    "review",
    "flashcards",
    "review",
  ]);
  await page.goto("/dashboard");
  await button("Ask Axo").click();
  await page.getByLabel("Question for Axo").fill("Explain chambers");
  await button("Send question").click();
  await expect(
    page.getByRole("log", { name: "Conversation with Axo" }),
  ).toContainText("From your personal slides");
  await page.getByText("Slide sources").click();
  await expect(
    page.getByRole("log", { name: "Conversation with Axo" }),
  ).toContainText("Solo lecture · Page 1");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("students can study an unassigned class deck and return to its evidence page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/decks/shared/") {
      await route.fulfill({
        json: {
          id: "shared",
          title: "Class lecture",
          file_type: "pdf",
          processing_status: "completed",
          page_count: 2,
          text_extraction: {
            status: "complete",
            total_pages: 2,
            missing_pages: [],
          },
          pages: [1, 2].map((n) => ({
            id: n,
            slide_number: n,
            image_url: readerImage,
            width: 400,
            height: 300,
          })),
        },
      });
      return true;
    }
    if (url.pathname === "/api/decks/shared/study/") {
      const card = {
        id: -1,
        page: 2,
        question: "Label?",
        answer: "An arrow",
        quote: "An arrow",
        options: [],
      };
      if (route.request().method() === "GET") {
        await route.fulfill({
          json: {
            ready: true,
            pages: [],
            summary: {},
            index: { status: "complete" },
            study: {},
          },
        });
      } else {
        expect(route.request().postDataJSON().action).toBe("flashcards");
        await route.fulfill({
          json: { study: { flashcards: [card] }, items: [card] },
        });
      }
      return true;
    }
  }, { ...profile, class_role: "student", personal_study: true, personal_documents: true } as typeof profile);
  await page.goto("/decks/shared");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Study").click();
  const dialog = page.getByRole("dialog", { name: "Study this document" });
  await dialog.getByRole("button", { name: "Flashcards", exact: true }).click();
  await button("Generate flashcards").click();
  await button("Reveal answer").click();
  await button("Read page 2").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByAltText("Page 2", { exact: true })).toBeVisible();
});

test("class upload files past questions at a sub-block without creating a topic", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let body = "";
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/slides/upload_and_process/") {
        body = route.request().postData() ?? "";
        await route.fulfill({ json: { id: "class-paper", page_count: 2 } });
        return true;
      }
    },
    { ...profile, past_questions: true } as typeof profile,
  );
  await page.goto("/courses");
  await page.getByRole("button", { name: "Upload to class" }).click();
  const dialog = page.getByRole("dialog", { name: "Upload to class" });
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  await expect(button("Slides")).toBeVisible();
  await button("Past questions").click();
  await button("Anatomy").click();
  await expect(dialog.getByLabel("Past paper title")).toBeVisible();
  await button("Upper limb").click();
  await button("Hand").click();
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({
      name: "Anatomy 2024.pdf",
      mimeType: "application/pdf",
      buffer: personalPdf(),
    });
  await button("Upload past questions").click();
  await expect
    .poll(() => body)
    .toContain('name="document_kind"\r\n\r\npast_question');
  for (const [field, value] of [
    ["subject", "anatomy"],
    ["block", "upper"],
    ["sub_block", "hand"],
  ])
    expect(body).toContain('name="' + field + '"\r\n\r\n' + value);
  expect(body).not.toContain('name="topic"');
});

test("class practice can generate new MCQs or theory with matching past questions and an empty bank", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const starts: unknown[] = [];
  await fixtures(page, async (route, url) => {
    if (url.pathname === "/api/quiz-attempts/practice-options/") {
      await route.fulfill({
        json: {
          scope_label: "Hand · Bones",
          slide: "practice-deck",
          available: { easy: 0, medium: 0, hard: 0 },
          generation: { papers: 2, maximum: 5 },
        },
      });
      return true;
    }
    if (url.pathname === "/api/quiz-attempts/") {
      starts.push(route.request().postDataJSON());
      await route.fulfill({
        status: 400,
        json: { error: "Please try again." },
      });
      return true;
    }
  });
  await page.goto("/quiz?slide=practice-deck");
  await expect(page.getByText(/2 past papers match/)).toBeVisible();
  for (const [index, choice] of ["MCQs", "theory"].entries()) {
    await page.getByRole("button", { name: "New " + choice }).click();
    await page.getByLabel("Number of questions").fill("2");
    await page
      .getByRole("button", {
        name: index ? "Generate theory questions" : "Generate MCQs",
      })
      .click();
    await expect.poll(() => starts.length).toBe(index + 1);
    expect(starts[index]).toMatchObject({
      class_group: 1,
      subject: "anatomy",
      block: "upper",
      sub_block: "hand",
      slide: "practice-deck",
      configuration: {
        mcq_count: index ? 0 : 2,
        theory_count: index ? 2 : 0,
        question_source: "ai",
      },
    });
  }
});

test("solo uploads a past paper to a curriculum section and practises written answers from the matching lecture", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const solo = {
    ...profile,
    class_group: null,
    class_role: "student",
    personal_documents: true,
    personal_study: true,
    past_questions: true,
  };
  const lecture = {
    id: "ae689310-2e9b-4aac-b717-1222c1d6bfe1",
    file_type: "pdf",
    title: "Hand anatomy",
    section: "b",
    pages: 1,
    page: 1,
    updated: "2026-01-01",
  };
  const paper = {
    ...lecture,
    id: "ae689310-2e9b-4aac-b717-1222c1d6bfe2",
    title: "Anatomy 2024",
    document_kind: "past_question",
  };
  let uploaded = "";
  const root = "/api/personal-documents/";
  await fixtures(
    page,
    async (route, url) => {
      const req = route.request();
      const reply = async (json: unknown) => {
        await route.fulfill({ json });
        return true;
      };
      if (url.pathname === "/api/personal-curriculum/")
        return reply([
          { id: "a", kind: "subject", name: "Anatomy", parent: null },
          { id: "b", kind: "block", name: "Upper limb", parent: "a" },
        ]);
      if (url.pathname === root) {
        if (req.method() === "GET")
          return reply(uploaded ? [lecture, paper] : [lecture]);
        uploaded = req.postData() ?? "";
        return reply(paper);
      }
      if (url.pathname.startsWith(root)) {
        if (url.pathname.endsWith("/study/")) {
          if (req.method() === "GET")
            return reply({
              index: { status: "complete" },
              summary: {},
              ready: true,
              pages: ["Lecture evidence."],
              study: {},
              theory_available: true,
              past_questions: 1,
              is_paper: url.pathname.includes(paper.id),
            });
          if (req.postDataJSON().action === "review") return reply({});
          expect(req.postDataJSON().action).toBe("theory");
          const items = [
            {
              id: -31,
              question: "Outline the features.",
              answer: "Model response",
              quote: "Lecture evidence.",
              page: 1,
              marks: 2,
              rubric: [{ criterion: "Names the features", marks: 2 }],
            },
          ];
          return reply({ items, study: { theory: items } });
        }
        await route.fulfill({
          contentType: "application/pdf",
          body: personalPdf(),
        });
        return true;
      }
    },
    solo as unknown as typeof profile,
  );
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/courses");
  await btn("Upload").click();
  await btn("Past questions").click();
  await page.getByLabel("Save under").selectOption("b");
  const chooser = page.waitForEvent("filechooser");
  await btn("Choose past questions").click();
  await (
    await chooser
  ).setFiles({
    name: "Anatomy 2024.pdf",
    mimeType: "application/pdf",
    buffer: personalPdf(),
  });
  await expect(page.getByText("Personal past questions")).toBeVisible();
  expect(uploaded).toContain('name="document_kind"\r\n\r\npast_question');
  expect(uploaded).toContain('name="section"\r\n\r\nb');
  await page.goto("/quiz");
  await page.getByRole("link", { name: /Hand anatomy/ }).click();
  await expect(page.getByText(/1 matching past paper/)).toBeVisible();
  await btn("Theory").click();
  await btn("Generate theory questions").click();
  await page.getByLabel("Your answer").fill("My response");
  await btn("Show marking guide").click();
  await expect(page.getByText("Names the features (2)")).toBeVisible();
  await btn("I got it right").click();
  await expect(page.getByText(/1 of 1 marked correct by you/)).toBeVisible();
});

test("a class paper opens its own sub-block and written practice finishes with lecture evidence", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const paper = {
    id: "reader-a",
    title: "Hand exam 2025",
    subject: subject.id,
    block: block.id,
    sub_block: sub.id,
  };
  const question = {
    id: "practice-written",
    question_type: "theory",
    question_text: "Explain the arrangement.",
    maximum_marks: 2,
    difficulty: "medium",
  };
  const root = "/api/quiz-attempts/";
  const attempt = {
    id: "written-session",
    exam_type: "practice",
    is_timed: false,
    mcq_total: 0,
    mcq_score: 0,
    theory_total: 1,
    flagged_questions: [],
    configuration: { question_source: "ai", scope_label: "Anatomy · Hand" },
  };
  const path = root + attempt.id + "/";
  let answer = "",
    submitted = false;
  await fixtures(page, async (route, url) => {
    const reply = async (json: unknown) => {
      await route.fulfill({ json });
      return true;
    };
    const request = route.request();
    if (url.pathname === root + "practice-catalogue/")
      return reply({ ...catalogue, past_questions: [paper] });
    if (url.pathname === "/api/slides/reader-a/")
      return reply({
        ...paper,
        document_kind: "past_question",
        class_group: 1,
        file_type: "pdf",
        page_count: 3,
      });
    if (url.pathname === root + "practice-options/") {
      expect(url.searchParams.get("sub_block")).toBe("hand");
      expect(url.searchParams.has("slide")).toBe(false);
      return reply({
        scope_label: "Anatomy · Hand",
        available: { easy: 0, medium: 0, hard: 0 },
        generation: { papers: 1, maximum: 5 },
      });
    }
    if (url.pathname === root && request.method() === "POST") {
      expect(request.postDataJSON()).toMatchObject({
        subject: "anatomy",
        block: "upper",
        sub_block: "hand",
        all_topics: true,
        configuration: { theory_count: 1, mcq_count: 0, question_source: "ai" },
      });
      return reply(attempt);
    }
    if (url.pathname === path + "answer/") {
      answer = request.postDataJSON().text_answer;
      return reply({ status: "Answer recorded" });
    }
    if (url.pathname === path + "submit/") {
      expect(answer).toBe("My explanation");
      submitted = true;
      return reply({ ...attempt, status: "submitted", overall_percentage: 75 });
    }
    if (url.pathname === path + "missed/")
      return reply({ missed_questions: [], total_missed: 0 });
    if (url.pathname === path || url.pathname === path + "result/")
      return reply({
        ...attempt,
        status: submitted ? "submitted" : "in_progress",
        answers_released: submitted,
        overall_percentage: submitted ? 75 : 0,
        questions: [
          submitted
            ? {
                ...question,
                ideal_answer: "Example answer",
                source_page: 2,
                source_text: "Lecture evidence.",
              }
            : question,
        ],
        responses: answer
          ? [
              {
                question,
                text_answer: answer,
                ai_score: 1.5,
                ai_evaluation_status: "completed",
              },
            ]
          : [],
        theory_score: submitted ? 1.5 : null,
        analysis_data: { theory_maximum_marks: 2, total_maximum_marks: 2 },
      });
    return readerResponse(route, url);
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/courses");
  await page.getByText("Past questions (1)").click();
  await page.getByRole("link", { name: /Hand exam 2025/ }).click();
  const nav = page.getByRole("navigation", { name: "Page navigation" });
  for (let i = 0; i < 2; i++)
    await nav.getByRole("button", { name: "Next" }).click();
  await nav.getByRole("link", { name: "Open Practice" }).click();
  await expect(page.getByText(/1 past paper matches/)).toBeVisible();
  await button("New theory").click();
  await page.getByLabel("Number of questions").fill("1");
  await button("Generate theory questions").click();
  await page.getByLabel("Written answer").fill("My explanation");
  await button("Submit").click();
  await button("Submit Exam").click();
  await expect(page.getByText("Model answer: Example answer")).toBeVisible();
  await expect(
    page.getByText(/Slide page 2 · “Lecture evidence/),
  ).toBeVisible();
});

for (const scope of ["personal", "class"] as const) {
  test(`smart folder imports mixed ${scope} files after review, deduplicates and retries safely`, async ({
    page,
  }, info) => {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const root = info.outputPath("Semester");
    const dir = root + "/Anatomy/Upper limb/Hand";
    await mkdir(dir + "/Slides", { recursive: true });
    await mkdir(dir + "/Past Questions", { recursive: true });
    const lecture = personalPdf();
    await writeFile(dir + "/Slides/Lecture.pdf", lecture);
    await writeFile(dir + "/Slides/Notes.pdf", lecture);
    await writeFile(
      dir + "/Past Questions/2024.pdf",
      Buffer.concat([lecture, Buffer.from("\n%paper")]),
    );
    await writeFile(root + "/unknown.txt", "ignored");
    await page.setViewportSize({ width: 360, height: 800 });
    const personal = scope === "personal";
    const paths = [
      [{ id: "a", name: "Anatomy" }],
      [
        { id: "a", name: "Anatomy" },
        { id: "u", name: "Upper limb" },
      ],
      [
        { id: "a", name: "Anatomy" },
        { id: "u", name: "Upper limb" },
        { id: "h", name: "Hand" },
      ],
    ];
    const identity = {
      ...profile,
      personal_study: true,
      personal_documents: true,
      past_questions: true,
      folder_import: true,
      ...(personal ? { class_role: "student", class_group: null } : {}),
    };
    const uploads: string[] = [];
    let files: { path: string; text: string; digest: string }[] = [];
    await fixtures(
      page,
      async (route, url) => {
        const req = route.request();
        if (url.pathname === "/api/folder-import/preview/") {
          const data = req.postDataJSON();
          files = data.files;
          expect(data.scope).toBe(scope);
          expect(data.user_id).toBe(42);
          expect(data.class_group).toBe(personal ? null : 1);
          await route.fulfill({
            json: {
              paths,
              can_create: personal,
              files: files.map((row) => {
                const paper = row.path.includes("Past Questions");
                return {
                  path: paths[paper ? 1 : 2],
                  document_kind: paper ? "past_question" : "slides",
                  review: paper,
                  source: "rules",
                };
              }),
            },
          });
          return true;
        }
        if (
          req.method() === "POST" &&
          [
            "/api/personal-documents/",
            "/api/slides/upload_and_process/",
          ].includes(url.pathname)
        ) {
          expect(url.pathname).toBe(
            personal
              ? "/api/personal-documents/"
              : "/api/slides/upload_and_process/",
          );
          uploads.push(req.postData() ?? "");
          if (uploads.length === 1)
            await route.fulfill({
              status: 503,
              json: { detail: "Temporary outage" },
            });
          else await route.fulfill({ status: 201, json: { id: "saved" } });
          return true;
        }
      },
      identity as typeof profile,
    );
    await page.goto("/courses");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button(personal ? "Upload" : "Upload to class").click();
    await button("Upload a folder").click();
    const dialog = page.getByRole("dialog", { name: "Import a folder" });
    await expect(dialog).toContainText(
      personal ? "Only you" : "Everyone in your class",
    );
    if (!personal) await dialog.getByRole("checkbox").uncheck();
    const event = page.waitForEvent("filechooser");
    await button("Choose folder").click();
    await (await event).setFiles(root);
    const review = page.getByRole("dialog", { name: "Review your files" });
    await expect(review).toContainText("1 duplicate · 1 skipped");
    expect(files).toHaveLength(2);
    expect(files[0].path).toContain("Semester/Anatomy/Upper limb/Hand/");
    expect(files[0].digest).toMatch(/^[a-f0-9]{64}$/);
    if (personal) expect(files[0].text).toContain("First revision");
    else expect(files[0].text).toBe("");
    expect(uploads).toHaveLength(0);
    await expect(button("Import 1 file")).toBeDisabled();
    await button("Review 2024.pdf").click();
    await page
      .getByRole("combobox", { name: "Sub-block", exact: true })
      .selectOption("h");
    await button("Confirm placement").click();
    expect(
      await review.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await button("Import 2 files").click();
    await expect(
      page.getByRole("dialog", { name: "Import summary" }),
    ).toContainText("2 saved");
    expect(uploads).toHaveLength(3);
    for (const body of uploads) {
      expect(body).toContain('"scope":"' + scope + '"');
      expect(body).toContain('"id":"h"');
      expect(body).toContain('"user_id":42');
      expect(body.includes('name="request_id"')).toBe(!personal);
    }
    expect(uploads.join("")).toContain(
      'name="document_kind"\r\n\r\npast_question',
    );
    expect(uploads.join("")).toContain('name="document_kind"\r\n\r\nslides');
    const first = uploads[0].match(/"digest":"([a-f0-9]+)"/)?.[1];
    expect(
      uploads.filter((body) => first && body.includes(first)),
    ).toHaveLength(2);
    await button("Done").click();
  });
}

test("smart folder stays gated on an older server without breaking single-file uploads", async ({
  page,
}) => {
  await fixtures(page);
  await page.goto("/courses");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Upload to class").click();
  await button("Upload a folder").click();
  await expect(
    page.getByText(/Folder uploads need the latest server update/),
  ).toBeVisible();
  await button("Close").click();
  await button("Upload to class").click();
  await button("Slides").click();
  await expect(button("Anatomy")).toBeVisible();
});

test("smart folder keeps class members' personal multi-file imports private and retries only failed items", async ({
  page,
}) => {
  const target = {
    ...profile,
    class_role: "student",
    personal_documents: true,
    personal_study: true,
    past_questions: true,
    folder_import: true,
  };
  const uploads: string[] = [];
  let release: () => void = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await fixtures(
    page,
    async (route, url) => {
      if (url.pathname === "/api/folder-import/preview/") {
        const { files, scope, class_group } = route.request().postDataJSON();
        expect([scope, class_group]).toEqual(["personal", null]);
        await route.fulfill({
          json: {
            can_create: true,
            paths: [],
            files: files.map(() => ({
              path: [{ name: "Anatomy" }, { name: "Upper limb" }],
              source: "rules",
              document_kind: "slides",
              review: false,
            })),
          },
        });
        return true;
      }
      if (route.request().method() !== "POST") return;
      if (url.pathname === "/api/slides/upload_and_process/")
        throw Error("Unexpected class upload");
      if (url.pathname === "/api/personal-documents/") {
        const body = route.request().postData() ?? "";
        const fail =
          body.includes("Retry.pdf") &&
          !uploads.some((u) => u.includes("Retry.pdf"));
        uploads.push(body);
        await hold;
        await route.fulfill({
          status: fail ? 400 : 201,
          json: fail ? { detail: "Check this file." } : { id: "saved" },
        });
        return true;
      }
    },
    target as typeof profile,
  );
  await page.goto("/decks");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Upload to class")).toHaveCount(0);
  await button("Upload").click();
  await button("Upload a folder").click();
  await page.getByRole("checkbox", { name: /Use AI/ }).uncheck();
  const event = page.waitForEvent("filechooser");
  await button("Choose multiple files instead").click();
  await (
    await event
  ).setFiles(
    ["Saved", "Retry"].map((name) => ({
      name: name + ".pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7 " + name),
    })),
  );
  await expect(page.getByText(/2 new curriculum sections/)).toBeVisible();
  await button("Import 2 files").click();
  await button("Continue in background").click();
  await expect.poll(() => uploads.length).toBe(2);
  release();
  await page.getByRole("button", { name: /Import summary/ }).click();
  await expect(page.getByText(/Check this file/)).toBeVisible();
  await button("Retry 1 file").click();
  await expect(page.getByText("2 saved", { exact: true })).toBeVisible();
  expect(uploads).toHaveLength(3);
  expect(uploads[2]).toContain("Retry.pdf");
  expect(
    uploads.every((row) => row.includes('"class_group":null')),
  ).toBeTruthy();
});
