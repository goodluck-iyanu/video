import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";

export default function RefundPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-6 py-16 text-sm leading-relaxed text-fg-muted">
        <h1 className="text-3xl font-semibold text-fg">Refund Policy</h1>
        <p>
          Failed video processing or rendering jobs automatically refund reserved credits back to
          your account balance. For billing errors or duplicate Paystack charges, submit a billing
          support ticket within 14 days for verification and refund processing.
        </p>
      </main>
      <MarketingFooter />
    </div>
  );
}
