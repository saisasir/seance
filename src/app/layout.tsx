import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { HalloweenScenery } from "@/components/Halloween";
import { ThemeToggle } from "@/components/ThemeToggle";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Séance",
  description: "Autopsy reports for abandoned GitHub projects.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#efe4cb" },
    { media: "(prefers-color-scheme: dark)", color: "#120d1c" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the head script sets data-theme on <html> before React loads, on purpose.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-rust focus:px-4 focus:py-3 focus:font-bold focus:text-paper-light"
        >
          Skip to content
        </a>
        <HalloweenScenery />
        <div className="relative z-10 mx-auto flex w-full max-w-4xl justify-end px-4 pt-4 sm:px-6">
          <ThemeToggle />
        </div>
        <main id="main" tabIndex={-1} className="relative z-10 mx-auto w-full max-w-4xl px-4 py-6 outline-none sm:px-6 sm:py-8 lg:py-10">
          {children}
        </main>
      </body>
    </html>
  );
}
