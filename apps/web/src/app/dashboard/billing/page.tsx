"use client";

import { DashboardShell } from "@/components/dashboard-shell";
import { Card } from "@/components/ui/card";

export default function BillingPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Credits & Billing</h1>
        <Card>
          <p className="text-sm text-fg-muted">
            Paystack subscription checkout, one-time credit top-ups, and auditable transaction
            history will be connected here in Stage 10.
          </p>
        </Card>
      </div>
    </DashboardShell>
  );
}
