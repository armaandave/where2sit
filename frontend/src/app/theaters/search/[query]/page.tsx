"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowRight, ChevronRight, MapPin, Search } from "lucide-react"
import {
  API_URL,
  Theater,
  formatHighlightAmenities,
  formatStreetLine,
  theaterHref,
} from "@/lib/api"
import VerifiedBadge from "@/components/VerifiedBadge"

export default function TheaterSearchResultsPage() {
  const params = useParams<{ query: string }>()
  const router = useRouter()
  const decodedQuery = decodeURIComponent(params.query || "").trim()

  const [inputVal, setInputVal] = useState(decodedQuery)
  const [theaters, setTheaters] = useState<Theater[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setInputVal(decodedQuery)
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    fetch(`${API_URL}/theaters/search?q=${encodeURIComponent(decodedQuery)}&limit=60`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Unable to search theaters.")
        return res.json()
      })
      .then((data) => {
        if (Array.isArray(data)) setTheaters(data)
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to search theaters.")
        }
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [decodedQuery])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = inputVal.trim()
    if (q) router.push(`/theaters/search/${encodeURIComponent(q)}`)
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-400 mb-6">
        <Link href="/" className="hover:text-zinc-900 transition-colors">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-zinc-700 font-medium">Search</span>
      </nav>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200/80">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-zinc-950">
            Results for &ldquo;{decodedQuery}&rdquo;
          </h1>
          {!loading && !error && (
            <p className="mt-1 font-mono text-xs text-zinc-500">
              {theaters.length} verified {theaters.length === 1 ? "theater" : "theaters"} found
            </p>
          )}
        </div>

        <form onSubmit={handleSearch} className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder="Search another theater or city..."
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-zinc-200 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 transition-colors"
          />
        </form>
      </div>

      <div className="mt-6 space-y-2.5">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-zinc-200/70 bg-white animate-pulse"
            />
          ))
        ) : error ? (
          <div className="rounded-xl border border-zinc-200/80 bg-white py-12 text-center text-sm text-red-600">
            {error}
          </div>
        ) : theaters.length === 0 ? (
          <div className="rounded-xl border border-zinc-200/80 bg-white py-14 text-center">
            <div className="font-display text-base font-medium text-zinc-900">
              No verified theaters matching &ldquo;{decodedQuery}&rdquo;
            </div>
            <p className="mt-1.5 text-sm text-zinc-500">
              Try searching by city name, theater chain, or a shorter keyword.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex h-9 items-center px-4 rounded-lg bg-zinc-950 text-white text-xs font-medium hover:bg-zinc-800 transition-colors"
            >
              Browse all cities
            </Link>
          </div>
        ) : (
          theaters.map((theater) => {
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
                      <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950">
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
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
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

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                    <div className="font-mono text-sm font-semibold text-zinc-950">
                      {theater.screens_count}{" "}
                      <span className="text-zinc-400 font-normal text-xs">
                        {theater.screens_count === 1 ? "screen" : "screens"}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-400 group-hover:text-zinc-900">
                      View screens
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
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
