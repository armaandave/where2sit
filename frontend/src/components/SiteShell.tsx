"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { Search } from "lucide-react"
import CommandSearch from "./CommandSearch"

export function BrandMark({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Curved cinema screen arc */}
      <path
        d="M3.5 7.5C8.5 5 15.5 5 20.5 7.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Quiet auditorium grid dots */}
      <circle cx="7" cy="12.5" r="1.15" fill="currentColor" opacity="0.28" />
      <circle cx="12" cy="12.5" r="1.15" fill="currentColor" opacity="0.28" />
      <circle cx="17" cy="12.5" r="1.15" fill="currentColor" opacity="0.28" />
      <circle cx="7" cy="16.5" r="1.15" fill="currentColor" opacity="0.28" />
      <circle cx="17" cy="16.5" r="1.15" fill="currentColor" opacity="0.28" />
      {/* Illuminated sweet-spot seat */}
      <circle cx="12" cy="16.5" r="2.25" fill="#D97706" />
    </svg>
  )
}

export default function SiteShell({ children }: { children: React.ReactNode }) {
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-zinc-950">
      <header className="sticky top-0 z-40 h-14 border-b border-zinc-200/80 bg-[#FAFAFA]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-zinc-950 hover:opacity-80 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 rounded-md"
          >
            <BrandMark className="w-5 h-5 text-zinc-950" />
            <span className="font-display font-semibold tracking-tight text-[15px]">
              where2sit
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/#cities"
              className="hidden sm:inline-flex text-sm text-zinc-500 hover:text-zinc-950 transition-colors px-2 py-1 rounded-md"
            >
              Cities
            </Link>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2.5 h-8 px-3 rounded-lg border border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 hover:border-zinc-300 transition-colors text-xs sm:text-sm shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
              aria-label="Open quick search"
            >
              <Search className="w-3.5 h-3.5 text-zinc-400" />
              <span className="hidden xs:inline sm:inline">Search theaters...</span>
              <span className="inline sm:hidden">Search</span>
              <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                ⌘K
              </kbd>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-zinc-200/80 bg-[#FAFAFA] mt-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <BrandMark className="w-4 h-4 text-zinc-700" />
            <span className="font-medium text-zinc-700">where2sit.com</span>
            <span className="text-zinc-300">·</span>
            <span>Verified US movie theater directory</span>
          </div>
          <div className="text-zinc-400">
            Cross-verified against live ticketing &amp; theater registries
          </div>
        </div>
      </footer>

      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  )
}
