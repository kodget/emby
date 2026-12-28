"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Copy, ArrowUpRight, RefreshCw } from "lucide-react";
import { useContentSessionKey } from "@/store/hooks";
import {
  previewWidget,
  widgetPath,
  options,
  rememberWidget,
  widgetKey,
} from "@/components/student/widget-sync";
import { widgetView, type Snapshot } from "@/lib/student/widget";
import { api } from "@/lib/api";
import AuthGuard from "@/components/auth/auth-guard";
import { Button } from "@/components/ui/button";

export default function Widgets() {
  return (
    <AuthGuard>
      <WidgetSetup key={useContentSessionKey()} />
    </AuthGuard>
  );
}
function WidgetSetup() {
  const [code, setCode] = useState<string | null>(null),
    [showFact, allow] = useState(false),
    [preview, show] = useState<Snapshot | null>(null);
  const [status, say] = useState(""),
    [busy, wait] = useState(true),
    [loaded, ready] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .get(widgetPath, options)
      .then(({ data }) => {
        if (!live) return;
        setCode(data.code);
        allow(data.showFact);
        ready(true);
      })
      .catch(() => {
        if (live)
          say("We couldn’t check your widget. Reload this page to try again.");
      })
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    show(null);
    previewWidget(showFact)
      .then((v) => {
        if (live) show(v);
      })
      .catch(() => {
        if (live)
          say(
            "We couldn’t load your study plan. Reload this page to try again.",
          );
      });
    return () => {
      live = false;
    };
  }, [showFact, loaded]);
  async function update(method: "post" | "put" | "delete") {
    const k = widgetKey();
    wait(true);
    say("");
    try {
      const fresh = method === "delete" ? null : await previewWidget(showFact);
      if (k !== widgetKey()) return;
      const { data } = await api.request({
        ...options,
        method,
        url: widgetPath,
        data: fresh ? { snapshot: fresh, showFact } : undefined,
      });
      if (k !== widgetKey()) return;
      rememberWidget(!!data.code, data.showFact);
      setCode(data.code);
      allow(data.showFact);
      if (fresh) show(fresh);
      say(
        data.code
          ? method === "post"
            ? "Your widget link is ready."
            : "Your widget is up to date."
          : "Your link is off. Remove the widget from your phone to clear its last image.",
      );
    } catch {
      say("We couldn’t update your widget. Please try again.");
    } finally {
      wait(false);
    }
  }
  const view = preview ? widgetView(preview) : null;
  const url = code ? location.origin + "/w/" + code : "";
  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-5 sm:px-8">
      <Link
        href="/settings"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary"
      >
        <ChevronLeft size={16} />
        Settings
      </Link>
      <h1 className="mb-6 font-display text-3xl font-bold">
        Home screen widget
      </h1>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="space-y-4">
          {view && (
            <section
              aria-label="Widget preview"
              className="space-y-3 rounded-3xl bg-primary p-5 text-white"
            >
              <div className="flex items-center justify-between font-bold">
                Emby
                <span className="rounded-full bg-highlight px-3 py-1 text-xs text-foreground">
                  {view.streak} in a row
                </span>
              </div>
              <div>
                <span className="text-sm">{view.when}</span>
                <h2 className="line-clamp-2 font-display text-xl font-bold wrap-anywhere">
                  {view.title}
                </h2>
              </div>
              {view.fact && (
                <div className="rounded-2xl bg-lilac p-3 text-sm wrap-anywhere text-foreground">
                  <p className="line-clamp-2 font-semibold">
                    {view.fact.question}
                  </p>
                  <p className="line-clamp-2">{view.fact.answer}</p>
                </div>
              )}
              <p className="text-sm">{view.message}</p>
              <p className="text-xs">Updated {view.updated}</p>
            </section>
          )}
          <p className="text-sm">
            Your widget shows the session that’s due now or coming up next.{" "}
            <Link
              href="/study-plan"
              className="font-medium text-primary underline"
            >
              Edit your study plan
            </Link>
          </p>
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input
              type="checkbox"
              checked={showFact}
              disabled={!!code || busy}
              className="size-5 accent-primary"
              onChange={(e) => allow(e.target.checked)}
            />
            Include a flashcard and its answer
          </label>
          {showFact && view && !view.fact && (
            <p className="text-sm">
              There’s no flashcard due for review right now.
            </p>
          )}
        </div>
        <section className="min-w-0 space-y-4 rounded-3xl border bg-card p-5 text-sm leading-relaxed">
          <h2 className="font-display text-xl font-bold">
            Set up on your phone
          </h2>
          <p>
            You’ll need a website widget app. Anyone with the link, including
            that app, can see your streak, upcoming session titles and any
            flashcard you include. Keep it private.
          </p>
          <p>
            Emby sends updates from this browser while it’s open, at most every
            15 minutes automatically. After a week without an update, the link
            stops showing your study details until you refresh it.
          </p>
          {code ? (
            <>
              <label className="block font-semibold">
                Private widget link
                <input
                  className="mt-2 w-full rounded-xl border bg-background p-3 font-normal"
                  readOnly
                  value={url}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                      say("Link copied.");
                    } catch {
                      say("Select the link above and copy it.");
                    }
                  }}
                >
                  <Copy />
                  Copy link
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => update("put")}
                >
                  <RefreshCw />
                  Refresh
                </Button>
              </div>
              <ol className="list-decimal space-y-3 pl-5">
                <li>
                  Open{" "}
                  <a
                    href="https://play.google.com/store/apps/details?id=com.ngjhd.websitewidget"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-primary"
                  >
                    Webglance for Android{" "}
                    <ArrowUpRight className="inline" size={14} />
                  </a>{" "}
                  or{" "}
                  <a
                    href="https://apps.apple.com/app/id1522169352"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-primary"
                  >
                    Widget Web for iPhone{" "}
                    <ArrowUpRight className="inline" size={14} />
                  </a>
                  .
                </li>
                <li>
                  Paste your link into the app, select the whole panel and
                  choose how often it should refresh.
                </li>
                <li>
                  Press and hold an empty spot on your home screen. Add the
                  companion app’s widget and select Emby.
                </li>
              </ol>
              <Button
                variant="outline"
                className="text-destructive"
                disabled={busy}
                onClick={() => update("delete")}
              >
                Turn off this link
              </Button>
              <p>Turn off the link before changing what the widget shows.</p>
            </>
          ) : (
            <Button disabled={busy || !view} onClick={() => update("post")}>
              {busy ? "Checking…" : "Create private link"}
            </Button>
          )}
          <p role="status" className="font-medium">
            {status}
          </p>
        </section>
      </div>
    </main>
  );
}
