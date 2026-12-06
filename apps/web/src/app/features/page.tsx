import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Card } from "@/components/ui/card";

const FEATURE_GROUPS = [
  {
    title: "Multimodal Video Understanding",
    items: [
      "Analyzes 10m to 60m+ long-form videos via chunked Gemini multimodal processing.",
      "Understands spoken arguments, scene transitions, visual cues, and standalone story arcs.",
      "Evaluates candidate clips on opening quality, context completeness, and audio clarity.",
    ],
  },
  {
    title: "Deterministic Video & Audio Editing",
    items: [
      "Smart speaker-aware 9:16, 1:1, and 16:9 reframing with manual crop overrides.",
      "Word-level karaoke, bold creator, podcast, and clean minimal caption presets.",
      "EBU R128 loudness normalization, silence trimming, and automatic music ducking.",
    ],
  },
  {
    title: "Agency & Brand Productivity",
    items: [
      "Multi-brand kits with logos, colors, fonts, watermarks, and intro/outro assets.",
      "Project folders, duplicate/rename workflows, transcript editing before render, and audit logs.",
      "Rights-first ingestion: direct uploads, authorized cloud drives, and permitted URLs.",
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-semibold">Platform Features</h1>
        <p className="mt-3 max-w-2xl text-fg-muted">
          Built to handle real long-form podcasts, tutorials, interviews, coaching sessions, and
          brand content with production-grade precision.
        </p>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {FEATURE_GROUPS.map((g) => (
            <Card key={g.title}>
              <h2 className="text-lg font-semibold">{g.title}</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-fg-muted">
                {g.items.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
