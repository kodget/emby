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

const card = {
  id: 11,
  source: "manual",
  front: "First question",
  back: "First answer",
  explanation: "",
  subject: "anatomy",
  block: "upper",
  sub_block: "hand",
  topic: "opaque-topic-42",
};
const deck = {
  subject_id: "topic_" + card.topic,
  subject_name: "Anatomy > Upper limb > Hand > Bones",
  total_cards: 1,
  due_today: 1,
};
const catalogue: Record<string, unknown> = {
  "/api/subjects/": [{ id: card.subject, name: "Anatomy", class_group: 1 }],
  "/api/blocks/": [
    { id: card.block, subject: card.subject, name: "Upper limb" },
  ],
  "/api/sub-blocks/": [{ id: card.sub_block, block: card.block, name: "Hand" }],
  "/api/topics/": [
    { id: card.topic, sub_block: card.sub_block, name: "Bones" },
  ],
  "/api/flashcards/stats/": {
    total_cards: 1,
    due_today: 1,
    total_reviews: 0,
    decks: [deck],
  },
  "/api/flashcards/due/": [card],
  "/auth/profile/": profile,
};
async function isolated(
  page: Page,
  handler: (route: Route, url: URL) => Promise<boolean | void>,
  signedIn = true,
) {
  if (signedIn)
    await page.addInitScript((user) => {
      sessionStorage.setItem("token", "test-only");
      sessionStorage.setItem("user", JSON.stringify(user));
    }, profile);
  await page.routeWebSocket("ws://127.0.0.1:8600/**", () => {});
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:3100") {
      if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
      return route.continue();
    }
    if (url.origin !== "http://127.0.0.1:8600") return route.abort();
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
        },
      });
    if (await handler(route, url)) return;
    return route.fulfill({ json: catalogue[url.pathname] ?? [] });
  });
}

async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

for (const width of [320, 1366]) {
  test(
    "topic deck, failed rating and final progress at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 850 });
      const filters: string[] = [];
      let rated = 0;
      await isolated(page, async (route, url) => {
        if (url.pathname === "/api/flashcards/due/" && url.search)
          filters.push(url.search);
        if (url.pathname === "/api/flashcards/11/review/") {
          rated++;
          await route.fulfill({ status: rated === 1 ? 503 : 200, json: {} });
          return true;
        }
      });
      await page.goto("/flashcards");
      await page.getByRole("link", { name: /Upper limb/ }).click();
      await expect(page.getByText(card.front, { exact: true })).toBeVisible();
      expect(filters).toContain("?topic=" + card.topic);
      await expect(
        page.getByRole("button", { name: /First answer/ }),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Reveal answer", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: /First answer/ }),
      ).toBeVisible();
      await fits(page);
      await page.getByRole("button", { name: /Good/ }).click();
      await expect(page.getByText(/Couldn’t save your rating/)).toBeVisible();
      await expect(
        page.getByRole("progressbar", { name: "Review progress" }),
      ).toHaveAttribute("aria-valuenow", "0");
      await page.keyboard.press("3");
      await expect(
        page.getByRole("heading", { name: "Session complete" }),
      ).toBeVisible();
      await expect(
        page.getByRole("progressbar", { name: "Review progress" }),
      ).toHaveAttribute("aria-valuenow", "100");
      expect(rated).toBe(2);
    },
  );
  test(
    "create, search and edit a labelled flashcard at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 600 : 850 });
      const writes: unknown[] = [];
      await isolated(page, async (route, url) => {
        if (!["/api/flashcards/", "/api/flashcards/11/"].includes(url.pathname))
          return;
        if (route.request().method() === "GET")
          await route.fulfill({ json: [] });
        else {
          const data = route.request().postDataJSON();
          writes.push(data);
          await route.fulfill({ json: { ...card, ...data } });
        }
        return true;
      });
      await page.goto("/flashcards/manage");
      await page.getByRole("button", { name: "New flashcard" }).click();
      const dialog = page.getByRole("dialog");
      for (const name of ["Anatomy", "Upper limb", "Hand", "Bones"])
        await dialog.getByRole("button", { name, exact: true }).click();
      await dialog.getByLabel("Front (question)").fill(card.front);
      await dialog.getByLabel("Back (answer)").fill(card.back);
      await dialog.getByRole("button", { name: "Create flashcard" }).click();
      await expect(page.getByText(card.front, { exact: true })).toBeVisible();
      const search = page.getByLabel("Search flashcards");
      await search.fill("unrelated");
      await expect(page.getByText("No matching flashcards")).toBeVisible();
      await search.fill("ANSWER");
      await page.getByRole("button", { name: "Edit flashcard" }).click();
      await expect(
        dialog.getByRole("button", { name: "Bones" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(
        await dialog.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.getBoundingClientRect().height <= innerHeight,
        ),
      ).toBe(true);
      await dialog.getByLabel("Back (answer)").fill("Edited answer");
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Edited answer")).toBeVisible();
      expect(writes).toHaveLength(2);
      for (const write of writes)
        expect(write).toMatchObject({
          subject: card.subject,
          block: card.block,
          sub_block: card.sub_block,
          topic: card.topic,
        });
      await fits(page);
    },
  );
}

test("checkout selects one plan with the keyboard and can recover from an outage", async ({
  page,
}) => {
  const plans: string[] = [];
  await page.setViewportSize({ width: 320, height: 640 });
  await isolated(page, async (route, url) => {
    if (url.pathname === "/api/payments/checkout/") {
      plans.push(route.request().postDataJSON().plan);
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
  });
  await page.goto("/payment");
  const monthly = page.getByRole("radio", { name: /Monthly/ }).first();
  await expect(monthly).toBeChecked();
  await monthly.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /Yearly/ })).toBeChecked();
  const button = page.getByRole("button", { name: "Pay ₦29,990" });
  await button.click();
  await expect(page.getByText(/couldn’t open checkout/)).toBeVisible();
  await expect(button).toBeEnabled();
  expect(plans).toEqual(["premium_yearly"]);
  await fits(page);
});

test("a payment retry cannot switch accounts or initiate a second checkout", async ({
  page,
}) => {
  const references: string[] = [];
  let checkout = 0;
  await isolated(page, async (route, url) => {
    if (url.pathname === "/api/payments/checkout/") checkout++;
    if (url.pathname === "/api/payments/verify/") {
      references.push(url.search);
      await route.fulfill({
        json: {
          success: references.length > 1,
          user: { ...profile, user_id: 99, is_premium: true },
        },
      });
      return true;
    }
    if (url.pathname === "/auth/profile/") {
      await route.fulfill({
        json: {
          ...profile,
          user_id: references.length === 2 ? 99 : 42,
          is_premium: true,
          subscription_tier: "premium",
          subscription_expires_at: "2099-01-01T00:00:00Z",
        },
      });
      return true;
    }
  });
  await page.goto("/payment/callback?trxref=receipt-123");
  await expect(page.getByText("Payment not yet confirmed")).toBeVisible();
  const retry = page.getByRole("button", { name: "Check again" });
  await retry.click();
  await expect(page.getByText(/We couldn’t confirm Premium/)).toBeVisible();
  const stored = () =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem("user")!));
  expect(await stored()).toMatchObject({ user_id: 42, is_premium: false });
  await retry.click();
  await expect(page.getByText("Premium is active")).toBeVisible();
  expect(await stored()).toMatchObject({ user_id: 42, is_premium: true });
  expect(references).toEqual(Array(3).fill("?reference=receipt-123"));
  expect(checkout).toBe(0);
});
test("active users see no checkout and malformed references make no request", async ({
  page,
}) => {
  let payments = 0;
  await isolated(page, async (route, url) => {
    if (url.pathname.startsWith("/api/payments/")) payments++;
    if (url.pathname === "/auth/profile/") {
      await route.fulfill({
        json: { ...profile, is_premium: true, subscription_tier: "premium" },
      });
      return true;
    }
  });
  await page.goto("/premium");
  await expect(page.getByText(/already have Premium/)).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.goto("/upgrade-success?reference=invalid%2Fvalue");
  await expect(page.getByText("Payment reference missing")).toBeVisible();
  expect(payments).toBe(0);
});

test("account information is available without a session on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await isolated(page, async () => {}, false);
  await page.goto("/signup");
  await page.getByRole("link", { name: "Using Emby" }).click();
  await expect(page.getByRole("heading", { name: "Using Emby" })).toBeVisible();
  await page.getByRole("link", { name: "Privacy and data" }).click();
  await expect(
    page.getByRole("heading", { name: "Privacy and data" }),
  ).toBeVisible();
  await fits(page);
});

test("credit purchases return to the credit balance without changing the plan", async ({
  page,
}) => {
  let premium = 0;
  let credits = 0;
  await isolated(page, async (route, url) => {
    if (url.pathname.startsWith("/api/payments/")) premium++;
    if (url.pathname === "/api/credits/verify-purchase/") {
      credits++;
      expect(route.request().postDataJSON()).toEqual({
        reference: "credit-ref",
      });
      await route.fulfill({ json: { credits_added: 100 } });
      return true;
    }
  });
  await page.addInitScript(() =>
    sessionStorage.setItem("emby.creditReceipt", "credit-ref"),
  );
  await page.goto("/payment/callback?reference=credit-ref");
  await expect(
    page.getByRole("link", { name: "View AI credits" }),
  ).toHaveAttribute("href", "/credits");
  expect(premium).toBe(0);
  expect(credits).toBe(1);
  expect(
    await page.evaluate(
      () => JSON.parse(sessionStorage.getItem("user")!).is_premium,
    ),
  ).toBe(false);
});

test("saved desktop navigation and phone notification controls work after reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (event) => {
    if (
      event.type() === "error" &&
      /hydration|didn.t match/i.test(event.text())
    )
      errors.push(event.text());
  });
  await isolated(page, async (route, url) => {
    if (url.pathname === "/api/learning/notifications/preferences/") {
      await route.fulfill({ json: { browser_push_enabled: false } });
      return true;
    }
  });
  await page.goto("/settings#notifications");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(
    page.getByRole("checkbox", { name: "Browser Push Notifications" }),
  ).toBeAttached();
  await fits(page);
  expect(errors).toEqual([]);
});

test("clearing or rejecting a file clears its title and keeps the class list visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await isolated(page, async (route, url) => {
    if (url.pathname === "/api/decks/") {
      await route.fulfill({
        json: [
          {
            id: "existing",
            title: "Existing class notes",
            file_type: "pdf",
            file_size: 100,
            page_count: 2,
            processing_status: "completed",
          },
        ],
      });
      return true;
    }
  });
  await page.goto("/decks");
  const file = page.locator("#deck-file");
  const title = page.getByLabel("Document Title");
  const setFile = (name: string, size: number) =>
    file.setInputFiles({
      name,
      mimeType: "application/pdf",
      buffer: Buffer.alloc(size),
    });
  await setFile("A".repeat(220) + ".pdf", 32);
  await expect(title).toHaveValue("A".repeat(200));
  await fits(page);
  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(title).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Upload Document" }),
  ).toBeDisabled();
  await setFile("empty.pdf", 0);
  await expect(page.getByText("The file is empty.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Existing class notes" }),
  ).toBeVisible();
  await setFile("empty.pdf", 32);
  await expect(page.getByText("The file is empty.")).toHaveCount(0);
  await expect(title).toHaveValue("empty");
});
