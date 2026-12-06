import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";

export default function CopyrightPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-6 py-16 text-sm leading-relaxed text-fg-muted">
        <h1 className="text-3xl font-semibold text-fg">Copyright, Takedown & Repeat Infringement Policy</h1>
        <p>
          Users must explicitly confirm content ownership or authorization before uploading or
          importing any video, background music, or visual asset.
        </p>
        <p>
          Rights holders may submit takedown notices via the Contact page or{" "}
          <code className="font-mono">POST /api/v1/copyright/report</code>. Verified infringing
          materials are removed promptly, and accounts with repeated violations are terminated.
        </p>
      </main>
      <MarketingFooter />
    </div>
  );
}
