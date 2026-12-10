import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ParseIQ — Your documents. Decoded intelligently.",
    template: "%s — ParseIQ",
  },
  description:
    "One intelligent workspace to organize, understand, and collaborate on all your documents.",
  applicationName: "ParseIQ",
  other: { "color-scheme": "light" },
};

// Light theme only: the OS setting must never change the site (PROJECT_SPEC §1).
export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#FAF8F2",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      style={{ colorScheme: "light" }}
      className={`${inter.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
