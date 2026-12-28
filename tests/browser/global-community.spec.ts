import { expect, test, type BrowserContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import type { UserProfile } from "../../lib/api";
import { harness } from "../../scripts/isolated-student-routes.cjs";

function verifiedStudents(): UserProfile[] {
  // CI installs Django. Frontend-only checkouts can run the same test with the
  // two minimal profiles when the Python integration dependencies aren't present.
  if (process.env.CI || process.env.EMBY_TEST_PYTHON) {
    return JSON.parse(
      execFileSync(
        process.env.EMBY_TEST_PYTHON || "python",
        ["-m", "tests.community_students"],
        { cwd: "backend", encoding: "utf8", timeout: 90000 },
      ),
    );
  }
  return ["Amaka", "Victor"].map(
    (name, i) =>
      ({
        id: i + 100,
        user_id: i + 1,
        username: name,
        full_name: name,
        email: name + "@example.test",
        class_group: i ? null : 1,
        school_name: i ? "" : "Example Medical School",
        set_name: i ? "" : "Invictus",
        class_role: "student",
        study_stage: "bms",
        study_phase: "preclinical",
        on_posting: false,
        email_verified: true,
        is_premium: true,
        subscription_tier: "premium",
        onboarding_completed: true,
        can_access_app: true,
      }) as UserProfile,
  );
}
test("Global connects two students across classes and keeps an open reply intact", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(150000);
  const profiles = verifiedStudents();
  expect(profiles[0].class_group).toBeTruthy();
  expect(profiles[1].class_group).toBeNull();
  const { request } = harness(profiles);
  let classWrites = 0;
  async function visit(
    context: BrowserContext,
    student: UserProfile,
    href: string,
  ) {
    const page = await context.newPage();
    await page.addInitScript((user) => {
      sessionStorage.setItem("user", JSON.stringify(user));
      sessionStorage.setItem("token", "test-student-" + user.user_id);
    }, student);
    await page.routeWebSocket("ws://127.0.0.1:8600/**", () => {});
    await page.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin === baseURL) {
        if (!url.pathname.startsWith("/api/student/")) return route.continue();
        const id = Number(
          req
            .headers()
            .authorization?.match(/^Bearer test-student-(\d+)$/)?.[1],
        );
        const { status, ...result } = await request(
          id,
          url.pathname.slice("/api/student/".length) + url.search,
          req.method(),
          req.postDataJSON() ?? undefined,
        );
        return route.fulfill({ status, json: result });
      }
      if (url.origin !== "http://127.0.0.1:8600") return route.abort();
      if (req.method() === "OPTIONS")
        return route.fulfill({
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
          },
        });
      if (url.pathname.startsWith("/api/community/") && req.method() !== "GET")
        classWrites++;
      return route.fulfill({
        json:
          url.pathname === "/auth/profile/"
            ? student
            : url.pathname === "/api/credits/balance/"
              ? { balance: 20 }
              : [],
      });
    });
    await page.goto(href);
    return page;
  }
  const a = await browser.newContext({
    baseURL,
    serviceWorkers: "block",
    viewport: { width: 360, height: 800 },
  });
  const b = await browser.newContext({
    baseURL,
    serviceWorkers: "block",
    viewport: { width: 320, height: 760 },
  });
  try {
    const author = await visit(a, profiles[0], "/community?feed=global");
    await author.getByRole("button", { name: "Music", exact: true }).click();
    await author
      .getByRole("button", { name: "Ask a question", exact: true })
      .click();
    const question = "What do you listen to when you revise?";
    await author.getByLabel("Post text").fill(question);
    await author.getByRole("button", { name: "Post to Global" }).click();
    const original = author.getByRole("article", { name: /Question by Amaka/ });
    await expect(original).toContainText(question);
    await original.getByRole("button", { name: "Reply", exact: true }).click();
    const draft = original.getByLabel("Write a reply");
    await draft.fill("I usually study in silence.");
    const visitor = await visit(b, profiles[1], "/community");
    const thread = visitor.getByRole("article", { name: /Question by Amaka/ });
    await expect(thread).toContainText(question);
    await expect(thread.getByLabel("Post options")).toHaveCount(0);
    await thread.getByRole("button", { name: "Like", exact: true }).click();
    await expect(
      thread.getByRole("button", { name: "Unlike", exact: true }),
    ).toBeVisible();
    await thread.getByRole("button", { name: "Reply", exact: true }).click();
    await thread
      .getByLabel("Write a reply")
      .fill("Instrumental jazz works for me.");
    await thread.getByLabel("Send reply").click();
    await expect(
      thread.getByText("Instrumental jazz works for me."),
    ).toBeVisible();
    await author.bringToFront();
    await author.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(original).toContainText("Instrumental jazz works for me.", {
      timeout: 5000,
    });
    await expect(draft).toHaveValue("I usually study in silence.");
    await original.getByLabel("Send reply").click();
    await expect(original).toContainText("2 replies");
    await visitor.goto("/community?feed=global&post=1");
    await expect(thread).toContainText("I usually study in silence.");
    await expect(thread).toContainText("Instrumental jazz works for me.");
    await expect(thread.getByLabel("Unlike", { exact: true })).toBeVisible();
    expect(
      await visitor.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await author.goto("/community?feed=class");
    await expect(author.getByText("No discussions yet")).toBeVisible();
    await expect(author.getByText(question)).toHaveCount(0);
    expect(classWrites).toBe(0);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
