import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Card } from "@/components/ui/card";

const STEPS = [
  {
    step: "01",
    title: "Upload or Import Authorized Media",
    desc: "Confirm ownership or creator authorization, upload MP4/MOV/WebM/MKV directly to object storage, or import from connected cloud drives.",
  },
  {
    step: "02",
    title: "Multimodal Understanding & Clip Scoring",
    desc: "Our pipeline extracts word-level transcripts, scene boundaries, and speech energy, then uses Gemini to identify and score standalone moments.",
  },
  {
    step: "03",
    title: "Refine in Studio & Render via FFmpeg",
    desc: "Edit transcript text, adjust start/end trims, choose an editing style and caption theme, preview framing, and export in 720p, 1080p, or 4K.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-5xl px-6 py-16">
        <h1 className="text-3xl font-semibold">How It Works</h1>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((s) => (
            <Card key={s.step}>
              <span className="font-mono text-xs text-accent">STEP {s.step}</span>
              <h2 className="mt-2 text-lg font-semibold">{s.title}</h2>
              <p className="mt-2 text-sm text-fg-muted">{s.desc}</p>
            </Card>
          ))}
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
