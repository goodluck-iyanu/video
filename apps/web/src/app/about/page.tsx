import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Card } from "@/components/ui/card";

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-16">
        <h1 className="text-3xl font-semibold">About</h1>
        <p className="text-fg-muted leading-relaxed">
          Owned and operated by <strong>Hoberg Digital Agency</strong>, this platform is engineered
          to transform user-owned and properly authorized long-form video into structured,
          professionally edited short-form clips.
        </p>
        <Card>
          <h2 className="text-lg font-semibold">Engineering Philosophy</h2>
          <p className="mt-2 text-sm text-fg-muted">
            We combine Google Gemini multimodal understanding for editorial comprehension with
            deterministic FFmpeg pipelines for predictable framing, audio clarity, and captions.
          </p>
        </Card>
      </main>
      <MarketingFooter />
    </div>
  );
}
