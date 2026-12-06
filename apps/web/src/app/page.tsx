import Link from "next/link";
import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-6xl px-6 py-20">
        <div className="max-w-3xl space-y-6">
          <Badge tone="neutral">Multimodal AI Video Intelligence + Deterministic Rendering</Badge>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Turn long-form videos into intentionally edited short-form clips.
          </h1>
          <p className="text-lg leading-relaxed text-fg-muted">
            Built for creators, podcasts, educators, agencies, and media teams. Analyze full
            10-minute to 60-minute+ videos with Gemini multimodal understanding, refine transcripts
            and framing in Studio, and export platform-ready MP4s.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/dashboard">
              <Button size="lg">Open Creator Dashboard</Button>
            </Link>
            <Link href="/pricing">
              <Button variant="secondary" size="lg">View Pricing</Button>
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-6 md:grid-cols-3">
          <Card>
            <h2 className="text-base font-semibold">Understands Before Cutting</h2>
            <p className="mt-2 text-sm text-fg-muted">
              Combines transcript context, scene boundaries, audio energy, and visual framing so
              every clip starts strong and ends with a complete point.
            </p>
          </Card>
          <Card>
            <h2 className="text-base font-semibold">Deterministic FFmpeg Engine</h2>
            <p className="mt-2 text-sm text-fg-muted">
              Smooth speaker-aware 9:16 reframing, word-level animated captions, EBU R128 loudness
              normalization, and music ducking without fragile guesswork.
            </p>
          </Card>
          <Card>
            <h2 className="text-base font-semibold">Rights-First & Transparent Credits</h2>
            <p className="mt-2 text-sm text-fg-muted">
              Only processes creator-owned or authorized media, with upfront credit estimates and
              auditable transaction history.
            </p>
          </Card>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
