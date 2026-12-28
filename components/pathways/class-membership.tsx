"use client";
import { useState } from "react";
import { authApi, classApi, type UserProfile } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function ClassMembership({ profile }: { profile: UserProfile }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (profile.class_role === "class_head")
    return (
      <p className="text-sm text-muted-foreground">
        Contact an administrator to change class as a class head.
      </p>
    );
  async function join() {
    setBusy(true);
    setError("");
    try {
      await classApi.joinClass(code);
    } catch {
      setError("Could not join this class. Check the code with your class head and try again.");
      setBusy(false);
      return;
    }
    // Discard the old profile before attempting a refresh. A full navigation
    // also clears in-memory documents, tutor history and outstanding requests.
    sessionStorage.removeItem("user");
    try {
      const updated = await authApi.getProfile();
      sessionStorage.setItem("user", JSON.stringify(updated));
      window.location.replace("/class");
    } catch {
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("refreshToken");
      window.location.replace("/signin");
    }
  }
  return (
    <details className="py-2" open={!profile.class_group}>
      <summary className="cursor-pointer py-2 text-sm font-semibold text-primary">
        {profile.class_group ? "Change class" : "Join with a class code"}
      </summary>
      {profile.class_group && (
        <p className="mb-2 max-w-lg text-sm">
          Joining as a student replaces your current membership. You’ll lose access to this class’s files and
          any upload permissions.
        </p>
      )}
      <p className="mb-3 text-sm text-muted-foreground">Your personal files and flashcards stay in Documents when you join.</p>
      <form
        className="max-w-md space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && code.length === 6) void join();
        }}
      >
        <label className="block text-sm font-medium">
          Class code
          <Input
            className="mt-2 min-h-11"
            value={code}
            maxLength={6}
            onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <Button className="min-h-11" disabled={busy || code.length !== 6 || profile.class_code === code}>
          {busy ? "Joining…" : profile.class_group ? "Switch to this class" : "Join class"}
        </Button>
      </form>
    </details>
  );
}
