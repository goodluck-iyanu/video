import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Card } from "@/components/ui/card";

const USE_CASES = [
  { role: "Podcast Owners", desc: "Turn 60-minute episodes into crisp multi-speaker vertical highlights." },
  { role: "YouTubers & Educators", desc: "Extract self-contained teaching moments with clean captions." },
  { role: "Marketing Agencies", desc: "Manage client brand kits, folders, and consistent export presets." },
  { role: "Coaches & Founders", desc: "Repurpose webinars and keynotes into daily authority clips." },
  { role: "News & Media Publishers", desc: "Process licensed broadcasts with strict rights attestation and audit trails." },
  { role: "Freelance Video Editors", desc: "Accelerate rough-cut discovery while keeping manual trim & crop control." },
];

export default function UseCasesPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-semibold">Use Cases</h1>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {USE_CASES.map((u) => (
            <Card key={u.role}>
              <h2 className="text-lg font-semibold">{u.role}</h2>
              <p className="mt-2 text-sm text-fg-muted">{u.desc}</p>
            </Card>
          ))}
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
