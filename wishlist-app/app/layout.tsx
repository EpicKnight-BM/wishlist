import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Geist, Geist_Mono } from "next/font/google";
import ThemeInit from "@/components/theme/ThemeInit";
import { cn } from "@/lib/utils";

const geistMono = Geist_Mono({subsets:['latin'],variable:'--font-mono'});

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: "Wishlist — Surprise preserved",
  description: "The wishlist app where owners never see claim status.",
  // Google sometimes refuses profile pictures when told which site is asking for them
  referrer: "same-origin",
};

export const viewport: Viewport = {
  // Lets the phone tab bar sit clear of the iPhone home indicator
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn( geist.variable, "font-mono", geistMono.variable)} suppressHydrationWarning>
      <body>
        <ThemeInit />
        {children}
      </body>
    </html>
  );
}
