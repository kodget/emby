"use client";

import {rememberWidget,widgetPath,options} from "@/components/student/widget-sync";
import {getStoredProfile} from "@/lib/guards";
import { Pattern } from "@/components/brand/pattern";
import { StudySettings } from "@/components/student/preferences";
import { toast } from "@/hooks/use-toast";
import { BookOpen, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock, Bell, User, LogOut, Trash2 } from "lucide-react";
import AuthGuard from "@/components/auth/auth-guard";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import { api } from "@/lib/api";

const tabs = [
  ["account", "Account", User],
  ["study", "Study habits", BookOpen],
  ["notifications", "Notifications", Bell],
  ["password", "Password", Lock],
] as const;
function message(description: string) {
  toast({ description });
}

export default function SettingsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<
    "account" | "study" | "password" | "notifications"
  >("account");
  useEffect(() => {
    const readTab = () =>
      setActiveTab(
        tabs.find(([id]) => "#" + id === location.hash)?.[0] ?? "account",
      );
    readTab();
    window.addEventListener("hashchange", readTab);
    return () => window.removeEventListener("hashchange", readTab);
  }, []);
  const { isSupported, isSubscribed, subscribe, unsubscribe } =
    usePushNotifications();
  const [passwordForm, setPasswordForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [notifications, setNotifications] = useState({
    academic_enabled: true,
    community_enabled: true,
    system_enabled: true,
    flashcards_enabled: true,
    planner_enabled: true,
    study_goal_enabled: true,
    streak_enabled: true,
    weak_area_enabled: true,
    browser_push_enabled: false,
  });
  const [loading, setLoading] = useState(false);
  const [prefsLoading, setPrefsLoading] = useState(true);

  useEffect(() => {
    const fetchPrefs = async () => {
      try {
        const { data } = await api.get(
          "/api/learning/notifications/preferences/",
        );
        if (data) {
          setNotifications({
            academic_enabled: data.academic_enabled,
            community_enabled: data.community_enabled,
            system_enabled: data.system_enabled,
            flashcards_enabled: data.flashcards_enabled,
            planner_enabled: data.planner_enabled,
            study_goal_enabled: data.study_goal_enabled,
            streak_enabled: data.streak_enabled,
            weak_area_enabled: data.weak_area_enabled,
            browser_push_enabled: data.browser_push_enabled,
          });
        }
      } catch (err) {
        console.error("Failed to fetch preferences", err);
      } finally {
        setPrefsLoading(false);
      }
    };
    fetchPrefs();
  }, []);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      message("Passwords do not match");
      return;
    }
    setLoading(true);
    try {
      const response = await api.post("/auth/change-password/", {
        old_password: passwordForm.current_password,
        new_password: passwordForm.new_password,
      });
      if (response.status >= 200 && response.status < 300) {
        message("Password changed successfully");
        setPasswordForm({
          current_password: "",
          new_password: "",
          confirm_password: "",
        });
      } else {
        message(response.data?.error || "Failed to change password");
      }
    } catch (error) {
      console.error("Failed to change password:", error);
      message("Failed to change password");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("refreshToken");
    sessionStorage.removeItem("user");
    router.push("/signin");
  };

  const handleDeleteAccount = async () => {
    if (
      !confirm(
        "Are you sure you want to delete your account? This action cannot be undone.",
      )
    ) {
      return;
    }
    try {
      const id=getStoredProfile()?.user_id;
      await api.delete(widgetPath,options);
      rememberWidget(false);
      await api.delete("/api/student/habits",options);
      localStorage.removeItem("emby:study:"+id);
      localStorage.removeItem("emby:study:"+id+":pending");
      await api.delete("/auth/profile/");
      message("Account deleted successfully");
      handleLogout();
    } catch (error) {
      console.error("Failed to delete account:", error);
      message("Failed to delete account");
    }
  };

  return (
    <AuthGuard>
      <div className="min-h-screen px-4 py-6 sm:px-6">
        <div className="max-w-4xl mx-auto">
          <header className="relative mb-5 overflow-hidden rounded-3xl bg-lilac px-5 py-7 sm:px-8">
            <Pattern
              purpose="announcement"
              className="absolute inset-y-0 right-0 w-1/4 opacity-60"
              scale={128}
            />
            <h1 className="font-display text-3xl font-bold">Settings</h1>
          </header>
          <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
            <nav
              aria-label="Settings"
              className="grid grid-cols-2 gap-1 self-start rounded-3xl border bg-card p-2 md:grid-cols-1"
            >
              {tabs.map(([id, label, Icon]) => (
                <button
                  key={id}
                  aria-pressed={activeTab === id}
                  onClick={() => {
                    setActiveTab(id);
                    history.replaceState(null, "", "#" + id);
                  }}
                  className="flex min-h-12 items-center gap-1.5 rounded-2xl px-2 text-xs font-semibold transition-colors hover:bg-lilac/60 aria-pressed:bg-primary aria-pressed:text-white sm:gap-3 sm:px-4 sm:text-sm"
                >
                  <Icon className="size-4 shrink-0" />
                  {label}
                </button>
              ))}
            </nav>
            <div className="min-w-0 rounded-3xl border bg-card p-4 sm:p-7">
              {activeTab === "study" && <StudySettings />}
              {activeTab === "account" && (
                <div className="space-y-6">
                  <h2 className="font-display text-2xl font-bold">
                    Your account
                  </h2>
                  <div className="space-y-4">
                    <Link
                      href="/profile"
                      className="flex min-h-16 items-center justify-between gap-2 rounded-2xl bg-lilac/50 p-4 transition-colors hover:bg-lilac"
                    >
                      <span>
                        <strong>Edit profile</strong>
                        <span className="mt-1 block text-sm">
                          Change your photo, study stage or what classmates can
                          see.
                        </span>
                      </span>
                      <ArrowUpRight className="shrink-0" size={20} />
                    </Link>
                    <Link
                      href="/settings#study"
                      onClick={() => setActiveTab("study")}
                      className="flex min-h-16 items-center justify-between gap-2 rounded-2xl bg-highlight/60 p-4 transition-colors hover:bg-highlight"
                    >
                      <span>
                        <strong>Study preferences</strong>
                        <span className="mt-1 block text-sm">
                          Set your session length and choose when to get
                          reminders.
                        </span>
                      </span>
                      <ArrowUpRight className="shrink-0" size={20} />
                    </Link>
                    <Link
                      href="/widgets"
                      className="flex min-h-16 items-center justify-between gap-2 rounded-2xl border p-4 transition-colors hover:bg-background"
                    >
                      <span>
                        <strong>Home screen widget</strong>
                        <span className="mt-1 block text-sm">
                          See your next session and streak on your phone.
                        </span>
                      </span>
                      <ArrowUpRight size={20} className="shrink-0" />
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="w-full px-6 py-3 border rounded-2xl font-semibold hover:bg-background transition-colors flex items-center justify-center gap-2"
                    >
                      <LogOut className="w-5 h-5" />
                      Sign out
                    </button>

                    <div className="pt-6 border-t">
                      <h3 className="text-lg font-medium text-destructive mb-2">
                        Delete your account
                      </h3>
                      <p className="text-muted-foreground mb-4 text-sm">
                        This permanently removes your account. You won’t be able
                        to sign back in.
                      </p>
                      <button
                        onClick={handleDeleteAccount}
                        className="px-6 py-3 border border-destructive/30 text-destructive hover:bg-destructive/5 rounded-xl font-medium press transition-colors flex items-center gap-2"
                      >
                        <Trash2 className="w-5 h-5" />
                        Delete Account
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Password Tab */}
              {activeTab === "password" && (
                <div>
                  <h2 className="text-2xl font-bold text-foreground mb-4">
                    Change Password
                  </h2>
                  <p className="text-muted-foreground mb-6">
                    Update your password to keep your account secure
                  </p>

                  <form onSubmit={handlePasswordChange} className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Current Password
                      </label>
                      <input
                        type="password"
                        value={passwordForm.current_password}
                        onChange={(e) =>
                          setPasswordForm({
                            ...passwordForm,
                            current_password: e.target.value,
                          })
                        }
                        className="w-full px-4 py-3 border border-border bg-card rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        New Password
                      </label>
                      <input
                        type="password"
                        value={passwordForm.new_password}
                        onChange={(e) =>
                          setPasswordForm({
                            ...passwordForm,
                            new_password: e.target.value,
                          })
                        }
                        className="w-full px-4 py-3 border border-border bg-card rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent"
                        required
                        minLength={8}
                      />
                      <p className="text-sm text-gray-500 mt-1">
                        Must be at least 8 characters
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Confirm New Password
                      </label>
                      <input
                        type="password"
                        value={passwordForm.confirm_password}
                        onChange={(e) =>
                          setPasswordForm({
                            ...passwordForm,
                            confirm_password: e.target.value,
                          })
                        }
                        className="w-full px-4 py-3 border border-border bg-card rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent"
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full px-6 py-3 bg-primary text-primary-foreground rounded-xl font-medium press transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {loading ? "Updating..." : "Update Password"}
                    </button>
                  </form>
                </div>
              )}

              {/* Notifications Tab */}
              {activeTab === "notifications" && (
                <div>
                  <h2 className="text-2xl font-bold text-foreground mb-4">
                    Notification Preferences
                  </h2>
                  <p className="text-muted-foreground mb-6">
                    Choose what notifications you want to receive
                  </p>

                  <div className="space-y-4">
                    {[
                      {
                        key: "academic_enabled",
                        label: "Academic Notifications",
                        desc: "Get notified about quizzes, practicals and academic activities",
                      },
                      {
                        key: "community_enabled",
                        label: "Community Activity",
                        desc: "Get notified about likes, replies, and comments",
                      },
                      {
                        key: "system_enabled",
                        label: "System Updates",
                        desc: "Important platform announcements and account alerts",
                      },
                      {
                        key: "flashcards_enabled",
                        label: "Flashcards Due",
                        desc: "Reminders when your flashcards are due for review",
                      },
                      {
                        key: "planner_enabled",
                        label: "Study Planner",
                        desc: "Get notified about upcoming tasks in your study plan",
                      },
                      {
                        key: "study_goal_enabled",
                        label: "Study Goals",
                        desc: "Updates on your personal study goals",
                      },
                      {
                        key: "streak_enabled",
                        label: "Streak Reminders",
                        desc: "Daily reminders to keep your streak going",
                      },
                      {
                        key: "weak_area_enabled",
                        label: "Weak Area Focus",
                        desc: "Recommendations based on your weak areas",
                      },
                      {
                        key: "browser_push_enabled",
                        label: "Browser Push Notifications",
                        desc: "Receive alerts on this device when Emby is in the background",
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between p-4 bg-gray-50 rounded-lg"
                      >
                        <div>
                          <h3 className="font-semibold text-foreground">
                            {item.label}
                          </h3>
                          <p className="text-sm text-muted-foreground">
                            {item.desc}
                          </p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={
                              notifications[
                                item.key as keyof typeof notifications
                              ]
                            }
                            onChange={async (e) => {
                              const checked = e.target.checked;
                              if (item.key === "browser_push_enabled") {
                                if (checked) {
                                  if (isSupported) {
                                    const success = await subscribe();
                                    if (success) {
                                      setNotifications({
                                        ...notifications,
                                        browser_push_enabled: true,
                                      });
                                    } else {
                                      message(
                                        "Failed to enable push notifications. Please check your browser permissions.",
                                      );
                                    }
                                  } else {
                                    message(
                                      "Push notifications are not supported in your browser.",
                                    );
                                  }
                                } else {
                                  if (isSupported) {
                                    await unsubscribe();
                                  }
                                  setNotifications({
                                    ...notifications,
                                    browser_push_enabled: false,
                                  });
                                }
                              } else {
                                setNotifications({
                                  ...notifications,
                                  [item.key]: checked,
                                });
                              }
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-muted peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                        </label>
                      </div>
                    ))}

                    <button
                      onClick={async () => {
                        try {
                          const res = await api.patch(
                            "/api/learning/notifications/preferences/",
                            notifications,
                          );
                          if (res.status >= 200 && res.status < 300) {
                            message(
                              "Notification preferences saved successfully",
                            );
                          } else {
                            message("Failed to save notification preferences");
                          }
                        } catch (err) {
                          console.error(err);
                          message("Failed to save notification preferences");
                        }
                      }}
                      className="w-full px-6 py-3 bg-primary text-primary-foreground rounded-xl font-medium press transition-colors mt-6"
                    >
                      Save Preferences
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}
