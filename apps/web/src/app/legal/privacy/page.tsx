import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-6 py-16 text-sm leading-relaxed text-fg-muted">
        <h1 className="text-3xl font-semibold text-fg">Privacy Policy & Data Retention</h1>
        <p>
          Hoberg Digital Agency collects only account, project, billing reference, and operational
          telemetry required to deliver video analysis and rendering services. Card details are
          never stored by our servers and are processed exclusively by Paystack.
        </p>
        <p>
          Temporary upload artifacts expire automatically after 24 hours, analysis proxies expire
          after 7 days, and users can permanently delete original videos and exported clips from
          their dashboard at any time.
        </p>
      </main>
      <MarketingFooter />
    </div>
  );
}
