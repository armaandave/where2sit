import "./globals.css"
import type { Metadata } from "next"
import { Inter, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google"
import SiteShell from "@/components/SiteShell"

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
})

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
  display: "swap",
})

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
  display: "swap",
})

export const metadata: Metadata = {
  title: {
    default: "Where2Sit — Find the best seat in any movie theater",
    template: "%s · Where2Sit",
  },
  description:
    "Verified US movie theaters, auditorium counts, and community-recommended best seats across every major city.",
  metadataBase: new URL("https://where2sit.com"),
  openGraph: {
    title: "Where2Sit — Find the best seat in any movie theater",
    description:
      "Verified US movie theaters, exact screen counts, and community-recommended best seats across major US cities.",
    url: "https://where2sit.com",
    siteName: "Where2Sit",
    type: "website",
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} ${mono.variable}`}>
      <body className="font-sans bg-[#FAFAFA] text-zinc-950 antialiased">
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  )
}
