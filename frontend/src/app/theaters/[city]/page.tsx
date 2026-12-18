"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, ChevronRight, MapPin, Search } from "lucide-react"
import {
  API_URL,
  Theater,
  formatHighlightAmenities,
  formatStreetLine,
  theaterHref,
} from "@/lib/api"
import VerifiedBadge from "@/components/VerifiedBadge"
import Loading from "./loading"

export default function TheatersByCityPage() {
  const params = useParams<{ city: string }>()
  const router = useRouter()
  const searchParams = useSearchParams()
  const stateParam = searchParams.get("state") || ""
  const chainFilter = searchParams.get("chain") || "all"

  const [theaters, setTheaters] = useState<Theater[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterText, setFilterText] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    const qs = stateParam ? `?state=${encodeURIComponent(stateParam)}` : ""
    fetch(`${API_URL}/theaters/by_city/${encodeURIComponent(params.city)}${qs}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 404) return []
        if (!res.ok) throw new Error("Unable to load theaters for this city.")
        return res.json()
      })
      .then((data) => {
        if (Array.isArray(data)) {
          setTheaters(data.filter((t: Theater) => t.screens_count && t.screens_count > 0))
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load theaters.")
        }
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [params.city, stateParam])

  const displayCity = useMemo(() => {
    if (theaters[0]?.city) return theaters[0].city
    return decodeURIComponent(params.city)
      .replace(/-/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
  }, [theaters, params.city])

  const displayState = theaters[0]?.state || stateParam || ""

  const availableChains = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of theaters) {
      const label = t.brand || "Independent"
      counts.set(label, (counts.get(label) || 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([label]) => label)
  }, [theaters])

  const totalScreens = useMemo(
    () => theaters.reduce((acc, t) => acc + (t.screens_count || 0), 0),
    [theaters]
  )

  const filteredTheaters = useMemo(() => {
    return theaters.filter((t) => {
      const brandLabel = (t.brand || "Independent").toLowerCase()
      if (chainFilter !== "all" && brandLabel !== chainFilter.toLowerCase()) {
        return false
      }
      if (filterText.trim()) {
        const q = filterText.trim().toLowerCase()
        const hay = `${t.name} ${t.street || ""} ${t.brand || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [theaters, chainFilter, filterText])

  const setChain = (value: string) => {
    const url = new URL(window.location.href)
    if (value === "all") url.searchParams.delete("chain")
    else url.searchParams.set("chain", value)
    router.replace(url.pathname + url.search, { scroll: false })
  }

  if (loading) return <Loading />

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-zinc-950">
          Could not load theaters
        </h1>
        <p className="mt-2 text-sm text-zinc-500">{error}</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-9 items-center px-4 rounded-lg bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
        >
          Back to home
        </Link>
      </div>
    )
  }

  if (theaters.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-zinc-950">
          No verified theaters in {displayCity}
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          Try searching a nearby major city or a specific theater name.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-9 items-center px-4 rounded-lg bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
        >
          Browse all cities
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-400 mb-6">
        <Link href="/" className="hover:text-zinc-900 transition-colors">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-zinc-700 font-medium">
          {displayCity}
          {displayState ? `, ${displayState}` : ""}
        </span>
      </nav>

      {/* City Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200/80">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-zinc-950">
            {displayCity}
            {displayState && <span className="text-zinc-400 font-normal">, {displayState}</span>}
          </h1>
          <p className="mt-1.5 font-mono text-xs text-zinc-500">
            {theaters.length} verified {theaters.length === 1 ? "theater" : "theaters"} ·{" "}
            {totalScreens} total {totalScreens === 1 ? "screen" : "screens"}
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={`Filter in ${displayCity}...`}
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-zinc-200 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 transition-colors"
          />
        </div>
      </div>

      {/* Chain Filter Pills */}
      {availableChains.length > 1 && (
        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setChain("all")}
            className={`shrink-0 h-8 px-3 rounded-full text-xs font-medium transition-colors ${
              chainFilter === "all"
                ? "bg-zinc-950 text-white"
                : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            All ({theaters.length})
          </button>
          {availableChains.map((chain) => {
            const active = chainFilter.toLowerCase() === chain.toLowerCase()
            return (
              <button
                key={chain}
                type="button"
                onClick={() => setChain(chain)}
                className={`shrink-0 h-8 px-3 rounded-full text-xs font-medium transition-colors ${
                  active
                    ? "bg-zinc-950 text-white"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950"
                }`}
              >
                {chain}
              </button>
            )
          })}
        </div>
      )}

      {/* Theater List */}
      <div className="mt-6 space-y-2.5">
        {filteredTheaters.length === 0 ? (
          <div className="rounded-xl border border-zinc-200/80 bg-white py-12 text-center text-sm text-zinc-500">
            No theaters match your filter.
          </div>
        ) : (
          filteredTheaters.map((theater) => {
            const amenities = formatHighlightAmenities(theater.amenities)
            return (
              <Link
                key={theater.id}
                href={theaterHref(theater)}
                className="group block rounded-2xl border border-zinc-200/80 bg-white p-5 hover:border-zinc-400 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950 group-hover:text-black">
                        {theater.name}
                      </h2>
                      <VerifiedBadge
                        source={theater.screens_count_source}
                        status={theater.verification_status}
                      />
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5 text-sm text-zinc-500">
                      <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate">{formatStreetLine(theater)}</span>
                    </div>

                    {(theater.brand || amenities.length > 0) && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {theater.brand && (
                          <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                            {theater.brand}
                          </span>
                        )}
                        {amenities.map((a) => (
                          <span
                            key={a}
                            className="rounded-md border border-zinc-200/80 bg-zinc-50/70 px-2 py-0.5 text-[11px] text-zinc-500"
                          >
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100">
                    <div className="font-mono text-sm font-semibold text-zinc-950">
                      {theater.screens_count}{" "}
                      <span className="text-zinc-400 font-normal text-xs">
                        {theater.screens_count === 1 ? "screen" : "screens"}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs text-zinc-400 group-hover:text-zinc-900 transition-colors">
                      <span>View screens</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </div>
              </Link>
            )
          })
        )}
      </div>
    </div>
  )
}
