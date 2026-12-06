"use client";

import React, { useState } from "react";
import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";

export default function ContactPage() {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    try {
      await apiFetch("/copyright/report", {
        method: "POST",
        body: JSON.stringify({ subject: `[Contact] ${subject}`, description: message }),
      });
      setStatus("Your inquiry has been logged for Hoberg Digital Agency support.");
      setSubject("");
      setMessage("");
    } catch {
      setStatus("Unable to reach API right now. Please sign in to submit a support ticket.");
    }
  };

  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-semibold">Contact Support</h1>
        <p className="mt-2 text-sm text-fg-muted">
          Reach Hoberg Digital Agency regarding enterprise plans, billing, or copyright notices.
        </p>
        <Card className="mt-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="subject" className="block text-sm font-medium">Subject</label>
              <input
                id="subject"
                required
                minLength={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="message" className="block text-sm font-medium">Message</label>
              <textarea
                id="message"
                required
                minLength={15}
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit">Send Message</Button>
            {status && <p className="text-sm text-fg-muted">{status}</p>}
          </form>
        </Card>
      </main>
      <MarketingFooter />
    </div>
  );
}
