import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Séance",
  description: "Autopsy reports for abandoned GitHub projects.",
};

export const viewport: Viewport = {
  themeColor: "#efe4cb",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-rust focus:px-4 focus:py-3 focus:font-bold focus:text-paper-light"
        >
          Skip to content
        </a>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-4xl px-4 py-6 outline-none sm:px-6 sm:py-10 lg:py-12">
          {children}
        </main>
      </body>
    </html>
  );
}
