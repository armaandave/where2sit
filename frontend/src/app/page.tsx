"use client"

import React, { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Search,
  MapPin,
  Film,
  ArrowRight,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react"
import {
  API_URL,
  CitySummary,
  SiteStats,
  Theater,
  cityHref,
  theaterHref,
} from "@/lib/api"

export default function HomePage() {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [focused, setFocused] = useState(false)
  const [stats, setStats] = useState<SiteStats | null>(null)
  const [cities, setCities] = useState<CitySummary[]>([])
  const [loadingCities, setLoadingCities] = useState(true)
  const [theaterHits, setTheaterHits] = useState<Theater[]>([])
  const [searching, setSearching] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [showAllCities, setShowAllCities] = useState(false)
  const [cityFilter, setCityFilter] = useState("")
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch(`${API_URL}/stats`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setStats(data))
      .catch(() => {})

    fetch(`${API_URL}/cities/summary`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setCities(data)
      })
      .catch(() => {})
      .finally(() => setLoadingCities(false))
  }, [])

  // Close dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setFocused(false)
      }
    }
    document.addEventListener("mousedown", onDocClick)
    return () => document.removeEventListener("mousedown", onDocClick)
  }, [])

  // Live unified theater search
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setTheaterHits([])
      setSearching(false)
      return
    }
    const controller = new AbortController()
    setSearching(true)
    const timer = setTimeout(() => {
      fetch(`${API_URL}/theaters/search?q=${encodeURIComponent(q)}&limit=6`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => {
          if (Array.isArray(data)) setTheaterHits(data)
        })
        .catch(() => {})
        .finally(() => setSearching(false))
    }, 140)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const qLower = query.trim().toLowerCase()
  const matchedCities = qLower
    ? cities
        .filter((c) => `${c.city}, ${c.state ?? ""}`.toLowerCase().includes(qLower))
        .slice(0, 4)
    : []

  const suggestions: Array<
    | { kind: "city"; data: CitySummary }
    | { kind: "theater"; data: Theater }
  > = [
    ...matchedCities.map((c) => ({ kind: "city" as const, data: c })),
    ...theaterHits.map((t) => ({ kind: "theater" as const, data: t })),
  ]

  useEffect(() => {
    setActiveIndex(0)
  }, [query, matchedCities.length, theaterHits.length])

  const openSuggestion = (item: (typeof suggestions)[number]) => {
    setFocused(false)
    if (item.kind === "city") {
      router.push(cityHref(item.data.city, item.data.state))
    } else {
      router.push(theaterHref(item.data))
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (suggestions[activeIndex]) {
      openSuggestion(suggestions[activeIndex])
      return
    }
    const q = query.trim()
    if (!q) return
    setFocused(false)
    router.push(`/theaters/search/${encodeURIComponent(q)}`)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!focused || suggestions.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex((prev) => (prev + 1) % suggestions.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length)
    } else if (e.key === "Escape") {
      setFocused(false)
    }
  }

  const filteredDirectory = cityFilter.trim()
    ? cities.filter((c) =>
        `${c.city}, ${c.state ?? ""}`
          .toLowerCase()
          .includes(cityFilter.trim().toLowerCase())
      )
    : cities

  const visibleCities = showAllCities || cityFilter.trim()
    ? filteredDirectory
    : filteredDirectory.slice(0, 24)

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6">
      {/* Hero */}
      <section className="pt-14 pb-12 sm:pt-20 sm:pb-16">
        <div className="max-w-2xl mx-auto text-center">
          {stats && stats.theaters_count > 0 && (
            <div className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-full border border-zinc-200/90 bg-white px-3.5 py-1.5 text-xs text-zinc-600 mb-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="whitespace-nowrap">
                <span className="font-mono text-zinc-900 font-medium">
                  {stats.theaters_count.toLocaleString()}
                </span>{" "}
                theaters
              </span>
              <span className="text-zinc-300">·</span>
              <span className="whitespace-nowrap">
                <span className="font-mono text-zinc-900 font-medium">
                  {stats.screens_count.toLocaleString()}
                </span>{" "}
                screens
              </span>
              <span className="text-zinc-300 hidden sm:inline">·</span>
              <span className="whitespace-nowrap hidden sm:inline">
                {stats.states_count} states verified
              </span>
            </div>
          )}

          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-[-0.035em] text-zinc-950 leading-[1.08]">
            Find the best seat in any theater.
          </h1>
          <p className="mt-4 text-base sm:text-[17px] text-zinc-500 leading-relaxed max-w-lg mx-auto">
            Look up verified auditorium counts and community-picked sweet spots before you book.
          </p>

          {/* Unified Instant Search */}
          <div ref={wrapperRef} className="relative mt-8 max-w-xl mx-auto text-left">
            <form onSubmit={handleSubmit}>
              <div
                className={`flex items-center h-13 rounded-2xl border bg-white px-4 transition-all shadow-[0_2px_10px_rgba(0,0,0,0.04)] ${
                  focused
                    ? "border-zinc-900 ring-4 ring-zinc-900/5"
                    : "border-zinc-200 hover:border-zinc-300"
                }`}
              >
                <Search className="w-4 h-4 text-zinc-400 shrink-0 mr-3" />
                <input
                  id="global-search"
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setFocused(true)
                  }}
                  onFocus={() => setFocused(true)}
                  onKeyDown={handleKeyDown}
                  placeholder="Search AMC Metreon, Alamo Drafthouse, New York..."
                  autoComplete="off"
                  className="w-full py-3.5 text-[15px] bg-transparent text-zinc-950 placeholder:text-zinc-400 focus:outline-none"
                />
                {searching && (
                  <Loader2 className="w-4 h-4 text-zinc-400 animate-spin mr-2 shrink-0" />
                )}
                {query && !searching && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("")
                      setTheaterHits([])
                    }}
                    className="p-1 text-zinc-400 hover:text-zinc-700 mr-1 rounded-md"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded-xl bg-zinc-950 text-white text-xs font-medium hover:bg-zinc-800 transition-colors shrink-0"
                >
                  Search
                </button>
              </div>
            </form>

            {/* Instant Dropdown */}
            {focused && qLower.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 z-30 rounded-2xl border border-zinc-200 bg-white shadow-xl overflow-hidden p-1.5">
                {suggestions.length === 0 && !searching ? (
                  <div className="px-4 py-6 text-center text-sm text-zinc-500">
                    No direct matches for &ldquo;{query}&rdquo;. Press Enter for full search.
                  </div>
                ) : (
                  <>
                    {matchedCities.length > 0 && (
                      <div className="mb-1">
                        <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          Cities
                        </div>
                        {matchedCities.map((c, idx) => (
                          <button
                            key={`${c.city}-${c.state}`}
                            type="button"
                            onMouseEnter={() => setActiveIndex(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault()
                              openSuggestion({ kind: "city", data: c })
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-colors ${
                              activeIndex === idx
                                ? "bg-zinc-100 text-zinc-950"
                                : "text-zinc-700 hover:bg-zinc-50"
                            }`}
                          >
                            <span className="flex items-center gap-2.5 text-sm font-medium">
                              <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                              {c.city}
                              {c.state ? `, ${c.state}` : ""}
                            </span>
                            <span className="font-mono text-xs text-zinc-400">
                              {c.theaters_count} theaters
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {theaterHits.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          Theaters
                        </div>
                        {theaterHits.map((t, tIdx) => {
                          const idx = matchedCities.length + tIdx
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onMouseEnter={() => setActiveIndex(idx)}
                              onMouseDown={(e) => {
                                e.preventDefault()
                                openSuggestion({ kind: "theater", data: t })
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-colors ${
                                activeIndex === idx
                                  ? "bg-zinc-100 text-zinc-950"
                                  : "text-zinc-700 hover:bg-zinc-50"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Film className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-zinc-950 truncate">
                                    {t.name}
                                  </div>
                                  <div className="text-xs text-zinc-500 truncate">
                                    {[t.city, t.state].filter(Boolean).join(", ")}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 ml-3">
                                <span className="font-mono text-xs text-zinc-400">
                                  {t.screens_count} scr
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-zinc-300" />
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Quick Jump Chips */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 text-xs text-zinc-500">
            <span className="text-zinc-400 mr-1">Popular:</span>
            {[
              { city: "New York", state: "NY" },
              { city: "Los Angeles", state: "CA" },
              { city: "Chicago", state: "IL" },
              { city: "San Francisco", state: "CA" },
              { city: "Austin", state: "TX" },
              { city: "Seattle", state: "WA" },
            ].map((item) => (
              <Link
                key={`${item.city}-${item.state}`}
                href={cityHref(item.city, item.state)}
                className="px-2.5 py-1 rounded-full border border-zinc-200/90 bg-white text-zinc-600 hover:text-zinc-950 hover:border-zinc-300 transition-colors"
              >
                {item.city}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Subtle Architectural Sweet-Spot Diagram Strip */}
      <section className="pb-14">
        <div className="rounded-2xl border border-zinc-200/80 bg-white px-6 py-6 sm:px-8 sm:py-7 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="max-w-md space-y-2 text-center md:text-left">
            <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-400">
              How it works
            </div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-zinc-950">
              Every auditorium has one ideal row.
            </h2>
            <p className="text-sm text-zinc-500 leading-relaxed">
              Pick a verified US theater, select your screen number, and see the exact seat
              moviegoers recommend—or log your own after the credits roll.
            </p>
          </div>

          {/* Minimal Schematic Sweet Spot Graphic */}
          <div className="shrink-0 w-full max-w-[270px] rounded-xl border border-zinc-100 bg-[#FAFAFA] px-5 py-4">
            <svg viewBox="0 0 220 18" className="w-full h-4 mb-2" aria-hidden="true">
              <path
                d="M 10 14 Q 110 2 210 14"
                fill="none"
                stroke="#18181B"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <div className="flex flex-col items-center gap-1.5">
              {["D", "E", "F", "G", "H"].map((row) => (
                <div key={row} className="flex items-center gap-1.5">
                  <span className="w-3 font-mono text-[9px] text-zinc-400">{row}</span>
                  {Array.from({ length: 11 }, (_, idx) => {
                    const isSpot = row === "G" && idx === 5
                    return (
                      <span
                        key={idx}
                        className={`w-2.5 h-2.5 rounded-[3px] ${
                          isSpot
                            ? "bg-amber-600 ring-4 ring-amber-500/20"
                            : "bg-zinc-200/90"
                        }`}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">Community pick</span>
              <span className="font-mono font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md">
                G6
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Major Cities Directory */}
      <section id="cities" className="scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950">
              Browse by city
            </h2>
            <p className="text-sm text-zinc-500 mt-0.5">
              {cities.length > 0
                ? `${cities.length.toLocaleString()} cities with verified active theaters`
                : "Verified theaters across major US cities"}
            </p>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder="Filter cities..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-zinc-200 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 transition-colors"
            />
          </div>
        </div>

        {loadingCities ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="h-[68px] rounded-xl border border-zinc-200/70 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : visibleCities.length === 0 ? (
          <div className="rounded-xl border border-zinc-200/80 bg-white py-12 text-center text-sm text-zinc-500">
            No cities matching &ldquo;{cityFilter}&rdquo;.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {visibleCities.map((c) => (
                <Link
                  key={`${c.city}-${c.state}`}
                  href={cityHref(c.city, c.state)}
                  className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white px-4 py-3.5 hover:border-zinc-400 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-zinc-950 truncate group-hover:text-black">
                      {c.city}
                      {c.state && (
                        <span className="text-zinc-400 font-normal">, {c.state}</span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-zinc-400">
                      {c.theaters_count} {c.theaters_count === 1 ? "theater" : "theaters"} ·{" "}
                      {c.screens_count} {c.screens_count === 1 ? "screen" : "screens"}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-300 group-hover:text-zinc-900 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                </Link>
              ))}
            </div>

            {!cityFilter.trim() && filteredDirectory.length > 24 && (
              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={() => setShowAllCities((prev) => !prev)}
                  className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 transition-colors"
                >
                  {showAllCities
                    ? "Show fewer cities"
                    : `Show all ${filteredDirectory.length} cities`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
