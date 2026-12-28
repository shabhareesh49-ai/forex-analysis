import type { Metadata } from "next";
import { TerminalShell } from "@/components/layout/terminal-shell";
import { TerminalProvider } from "@/components/providers/terminal-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "Market Analysis",
  description: "Personal Forex and Gold historical analysis and research workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased bg-[#07080a] text-[#e8ecf1] min-h-screen">
        <TerminalProvider>
          <TerminalShell>{children}</TerminalShell>
        </TerminalProvider>
      </body>
    </html>
  );
}
