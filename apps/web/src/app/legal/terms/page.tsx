import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-6 py-16 text-sm leading-relaxed text-fg-muted">
        <h1 className="text-3xl font-semibold text-fg">Terms of Service</h1>
        <p>
          These Terms govern use of the AI video editing SaaS operated by Hoberg Digital Agency.
          You retain ownership of your original uploaded media and generated clips.
        </p>
        <p>
          You represent and warrant that you own or possess all necessary licenses and permissions
          for every video, audio track, logo, and image submitted to the platform.
        </p>
        <p>
          Abuse, automated scraping, circumvention of DRM or platform access controls, and repeat
          copyright infringement will result in immediate account suspension.
        </p>
      </main>
      <MarketingFooter />
    </div>
  );
}
