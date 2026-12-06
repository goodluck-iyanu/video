import React from "react";

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-xl border border-border bg-surface p-6 ${className}`}>
      {children}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
  children: React.ReactNode;
}) {
  const tones = {
    neutral: "bg-surface-elevated text-fg-muted border-border",
    accent: "bg-blue-500/10 text-accent border-blue-500/20",
    success: "bg-emerald-500/10 text-success border-emerald-500/20",
    warning: "bg-amber-500/10 text-warning border-amber-500/20",
    danger: "bg-red-500/10 text-danger border-red-500/20",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
