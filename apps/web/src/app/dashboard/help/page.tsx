"use client";

import React, { useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

export default function DashboardHelpPage() {
  const [category, setCategory] = useState("clip_quality");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch("/support/tickets", {
      method: "POST",
      token,
      body: JSON.stringify({ category, subject, description }),
    });
    setMsg("Support ticket submitted.");
    setSubject("");
    setDescription("");
  };

  return (
    <DashboardShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-semibold">Help & Issue Reporting</h1>
        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="cat" className="block text-sm font-medium">Category</label>
              <select
                id="cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              >
                <option value="clip_quality">Inaccurate Clip Selection</option>
                <option value="subtitle_error">Subtitle / Transcript Error</option>
                <option value="billing">Billing & Credits</option>
                <option value="copyright">Copyright / Takedown</option>
                <option value="bug">Processing / Rendering Error</option>
              </select>
            </div>
            <div>
              <label htmlFor="ticket-subj" className="block text-sm font-medium">Subject</label>
              <input
                id="ticket-subj"
                required
                minLength={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ticket-desc" className="block text-sm font-medium">Details</label>
              <textarea
                id="ticket-desc"
                required
                minLength={10}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit">Submit Support Ticket</Button>
            {msg && <p className="text-sm text-success">{msg}</p>}
          </form>
        </Card>
      </div>
    </DashboardShell>
  );
}
