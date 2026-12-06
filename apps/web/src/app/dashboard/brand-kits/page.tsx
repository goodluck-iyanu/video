"use client";

import { DashboardShell } from "@/components/dashboard-shell";
import { Card } from "@/components/ui/card";

export default function BrandKitsPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Brand Kits</h1>
        <Card>
          <p className="text-sm text-fg-muted">
            Manage logos, fonts, subtitle themes, watermarks, and intro/outro presets across
            creator and agency workspaces.
          </p>
        </Card>
      </div>
    </DashboardShell>
  );
}
