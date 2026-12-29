"use client";

import { EmbyLogo } from "@/components/brand/emby-logo";
import { useEffect, useState } from "react";
import { canAccessAdmin } from "@/lib/guards";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { authApi, adminApi } from "@/lib/api";
import { UserProfile } from "@/lib/api";
import { LayoutDashboard, CreditCard, LogOut, Menu, X } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [schema, setSchema] = useState<any[]>([]);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // If we're on the login page, don't check auth here
    if (pathname === "/admin/login") {
      setLoading(false);
      return;
    }

    const checkAuth = async () => {
      try {
        const profile = await authApi.getProfile();
        if (!canAccessAdmin(profile)) {
          setUser(null);
          setSchema([]);
          router.push("/admin/login");
        } else {
          setUser(profile);
          // Fetch dynamic schema for admin sidebar
          try {
             const adminSchema = await adminApi.getSchema();
             setSchema(adminSchema);
          } catch (e) {
             console.error("Failed to load schema", e);
          }
        }
      } catch (error) {
        router.push("/admin/login");
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, [pathname, router]);

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  if (loading) {
    return <div className="flex h-screen w-full items-center justify-center bg-muted"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div></div>;
  }

  if (!user) return null;

  const coreNavigation = [
    { name: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { name: "Users", href: "/admin/users", icon: studyIcons.class },
    { name: "Curriculum", href: "/admin/curriculum", icon: studyIcons.read },
    { name: "Payments", href: "/admin/payments", icon: CreditCard },
  ];

  const handleLogout = () => {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("refreshToken");
    sessionStorage.removeItem("user");
    router.push("/admin/login");
  };

  return (
    <div className="studio-app flex h-dvh overflow-hidden bg-background">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div
        className={`fixed inset-y-0 left-0 z-30 w-64 shrink-0 transform bg-card border-r border-border transition-transform duration-200 lg:static lg:visible lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full invisible"
        } flex flex-col overflow-y-auto`}
      >
        <div className="flex items-center justify-between h-16 px-6 border-b border-border shrink-0">
          <span className="flex items-center gap-3 text-sm font-bold"><EmbyLogo className="w-24" /> Admin</span>
          <button aria-label="Close menu" className="grid size-11 place-items-center lg:hidden" onClick={() => setSidebarOpen(false)}>
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
        <div className="flex flex-col py-4 shrink-0">
          <div className="px-6 mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Overview</div>
          {coreNavigation.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`mx-3 flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium ${
                  isActive
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
                onClick={() => setSidebarOpen(false)}
              >
                <item.icon className={`w-5 h-5 mr-3 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
                {item.name}
              </Link>
            )
          })}
        </div>

        {/* Dynamic Schema Navigation */}
        {schema.map((app) => (
          <div key={app.app_label} className="flex flex-col py-2 shrink-0">
            <div className="px-6 mb-1 mt-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{app.app_name}</div>
            {app.models.map((model: any) => {
              const href = `/admin/manage/${app.app_label}/${model.model_name}`;
              const isActive = pathname === href || pathname.startsWith(href + "/");
              return (
                <Link
                  key={model.model_name}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={`mx-3 flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium ${
                    isActive
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                  onClick={() => setSidebarOpen(false)}
                >
                  <span className="ml-8">{model.verbose_name_plural}</span>
                </Link>
              );
            })}
          </div>
        ))}
        <div className="h-20 shrink-0"></div>
      </div>

      {/* Main Content */}
      <div className="flex min-w-0 flex-col flex-1 overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between h-16 shrink-0 px-4 sm:px-6 bg-card border-b border-border">
          <button
            aria-label="Open menu"
            aria-expanded={sidebarOpen}
            className="grid size-11 place-items-center text-foreground lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-6 h-6" />
          </button>

          <div className="flex items-center space-x-4 ml-auto">
            <div className="flex items-center space-x-2">
              <span className="text-sm font-medium text-foreground hidden sm:block">
                {user.full_name || user.username}
              </span>
              <Avatar className="h-8 w-8">
                <AvatarImage src={user.photo_url || undefined} />
                <AvatarFallback className="bg-primary/20 text-primary">
                  {user.username.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </div>
            <button
              aria-label="Sign out"
              onClick={handleLogout}
              className="flex items-center text-sm font-medium text-red-600 hover:text-red-700 transition-colors"
            >
              <LogOut className="w-4 h-4 mr-1" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        {/* Main scrollable area */}
        <main id="main-content" className="min-w-0 flex-1 overflow-y-auto">
          <div className="workspace-page">{children}</div>
        </main>
      </div>
    </div>
  );
}
