"use client";

import React from "react";
import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { useTheme } from "@/components/theme-provider";

export function MarketingHeader() {
  const { theme, toggleTheme } = useTheme();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="font-mono text-base font-semibold tracking-tight">ClipForge Dev</span>
          <Badge tone="accent">Hoberg Digital Agency</Badge>
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-6 text-sm text-fg-muted md:flex">
          <Link href="/features" className="hover:text-fg">Features</Link>
          <Link href="/how-it-works" className="hover:text-fg">How It Works</Link>
          <Link href="/pricing" className="hover:text-fg">Pricing</Link>
          <Link href="/use-cases" className="hover:text-fg">Use Cases</Link>
          <Link href="/help" className="hover:text-fg">Help</Link>
        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Toggle color theme"
            onClick={toggleTheme}
            className="rounded-lg border border-border p-2 text-fg-muted hover:bg-surface-elevated hover:text-fg"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link href="/login">
            <Button variant="ghost" size="sm">Log in</Button>
          </Link>
          <Link href="/register">
            <Button size="sm">Get Started</Button>
          </Link>
        </div>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-surface py-12 text-sm text-fg-muted">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 md:grid-cols-4">
        <div className="space-y-2">
          <p className="font-mono font-semibold text-fg">ClipForge Dev</p>
          <p>Owned and operated by Hoberg Digital Agency. Temporary development identity.</p>
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-fg">Product</p>
          <ul className="space-y-1">
            <li><Link href="/features" className="hover:text-fg">Features</Link></li>
            <li><Link href="/how-it-works" className="hover:text-fg">How It Works</Link></li>
            <li><Link href="/pricing" className="hover:text-fg">Pricing</Link></li>
            <li><Link href="/use-cases" className="hover:text-fg">Use Cases</Link></li>
          </ul>
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-fg">Company & Support</p>
          <ul className="space-y-1">
            <li><Link href="/about" className="hover:text-fg">About</Link></li>
            <li><Link href="/contact" className="hover:text-fg">Contact</Link></li>
            <li><Link href="/help" className="hover:text-fg">Help Centre & FAQs</Link></li>
          </ul>
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-fg">Legal & Compliance</p>
          <ul className="space-y-1">
            <li><Link href="/legal/terms" className="hover:text-fg">Terms of Service</Link></li>
            <li><Link href="/legal/privacy" className="hover:text-fg">Privacy Policy</Link></li>
            <li><Link href="/legal/copyright" className="hover:text-fg">Copyright Policy</Link></li>
            <li><Link href="/legal/refunds" className="hover:text-fg">Refund Policy</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
