import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: {
    default: "ClipForge Dev — AI Video Editing & Short-Form Studio",
    template: "%s | ClipForge Dev",
  },
  description:
    "Transform authorized long-form videos into professionally edited short-form clips with Gemini multimodal intelligence and deterministic FFmpeg rendering. Built by Hoberg Digital Agency.",
  openGraph: {
    title: "ClipForge Dev — AI Video Editing & Short-Form Studio",
    description:
      "Turn long-form podcasts, tutorials, interviews, and creator videos into intentional short-form clips.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-bg text-fg antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
