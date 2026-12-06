"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CreditCard,
  Film,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  Settings,
  Shield,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { clearStoredSession } from "@/lib/auth";
import { Badge } from "@/components/ui/card";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/projects", label: "Projects", icon: FolderKanban },
  { href: "/dashboard/clips", label: "Saved Clips", icon: Film },
  { href: "/dashboard/brand-kits", label: "Brand Kits", icon: Palette },
  { href: "/dashboard/billing", label: "Credits & Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Account Settings", icon: Settings },
  { href: "/dashboard/help", label: "Help & Support", icon: HelpCircle },
  { href: "/admin", label: "Admin", icon: Shield },
];

export function DashboardShell({
  creditsAvailable,
  planName,
  children,
}: {
  creditsAvailable?: number;
  planName?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await clearStoredSession();
    router.push("/login");
  };

  return (
    <div className="flex min-h-screen bg-bg text-fg">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-border bg-surface p-4 transition-transform md:static md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-2 py-2">
          <Link href="/" className="font-mono text-sm font-semibold">
            ClipForge Dev
          </Link>
          <button
            type="button"
            aria-label="Close navigation"
            className="md:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Dashboard" className="mt-6 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-accent text-accent-fg"
                    : "text-fg-muted hover:bg-surface-elevated hover:text-fg"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-8 rounded-lg border border-border bg-surface-elevated p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-fg-muted">Plan</span>
            <Badge tone="accent">{planName ?? "Free"}</Badge>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-fg-muted">Credits</span>
            <span className="font-mono font-semibold">{creditsAvailable ?? "—"}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="mt-4 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-fg-muted hover:bg-surface-elevated hover:text-fg"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border bg-surface px-6 py-3">
          <button
            type="button"
            aria-label="Open navigation"
            className="rounded-md border border-border p-1.5 md:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="text-sm text-fg-muted">Creator Productivity Workspace</div>
          <button
            type="button"
            aria-label="Toggle theme"
            onClick={toggleTheme}
            className="rounded-lg border border-border p-2 text-fg-muted hover:bg-surface-elevated hover:text-fg"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
