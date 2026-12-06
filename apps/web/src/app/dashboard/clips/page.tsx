"use client";

import { DashboardShell } from "@/components/dashboard-shell";
import { Card } from "@/components/ui/card";

export default function SavedClipsPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Saved Clips & Exports</h1>
        <Card>
          <p className="text-sm text-fg-muted">
            Rendered clips and expiring download links from your projects will appear here once
            Stage 7 rendering jobs complete.
          </p>
        </Card>
      </div>
    </DashboardShell>
  );
}
