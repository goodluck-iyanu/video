import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Card } from "@/components/ui/card";

const FAQS = [
  {
    q: "Which video formats are supported?",
    a: "Direct uploads support MP4, MOV, WebM, and MKV files that can be decoded safely by FFmpeg.",
  },
  {
    q: "Can I paste any TikTok, YouTube, or Instagram link?",
    a: "No. In compliance with copyright law and platform terms, we only process user-uploaded videos, authorized cloud files, or creator-permitted media URLs.",
  },
  {
    q: "How do credits work?",
    a: "Before processing starts, you see an upfront credit estimate based on video duration and export settings. Failed jobs release reserved credits automatically.",
  },
  {
    q: "Can I edit the AI transcript and clip timestamps before rendering?",
    a: "Yes. Every clip opens in Studio where you can trim start/end times, fix transcript words, adjust crop framing, and select caption styles.",
  },
];

export default function HelpPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-4xl px-6 py-16">
        <h1 className="text-3xl font-semibold">Help Centre & FAQs</h1>
        <div className="mt-10 space-y-4">
          {FAQS.map((f) => (
            <Card key={f.q}>
              <h2 className="text-base font-semibold">{f.q}</h2>
              <p className="mt-2 text-sm text-fg-muted">{f.a}</p>
            </Card>
          ))}
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
