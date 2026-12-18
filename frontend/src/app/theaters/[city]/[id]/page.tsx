"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import {
  ArrowRight,
  ChevronRight,
  ExternalLink,
  MapPin,
} from "lucide-react"
import {
  API_URL,
  Theater,
  cityHref,
  formatHighlightAmenities,
  formatStreetLine,
} from "@/lib/api"
import VerifiedBadge from "@/components/VerifiedBadge"
import Loading from "./loading"

export default function TheaterDetailsPage() {
  const params = useParams<{ city: string; id: string }>()
  const [theater, setTheater] = useState<Theater | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    fetch(`${API_URL}/theaters/${params.id}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Theater not found.")
        return res.json()
      })
      .then((data) => setTheater(data))
      .catch((err) => {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load theater.")
        }
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [params.id])

  if (loading) return <Loading />

  if (error || !theater) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-zinc-950">
          Theater not found
        </h1>
        <p className="mt-2 text-sm text-zinc-500">{error || "This theater does not exist."}</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-9 items-center px-4 rounded-lg bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
        >
          Back to home
        </Link>
      </div>
    )
  }

  const cityName = theater.city || theater.address?.city || decodeURIComponent(params.city)
  const stateName = theater.state || theater.address?.state
  const amenities = formatHighlightAmenities(theater.amenities)
  const mapsUrl =
    theater.lat && theater.lon
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${theater.name} ${formatStreetLine(theater)}`
        )}`
      : null

  const ratedCount = (theater.screens || []).filter((s) => Boolean(s.best_seat)).length

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400 mb-6">
        <Link href="/" className="hover:text-zinc-900 transition-colors">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link
          href={cityHref(cityName, stateName)}
          className="hover:text-zinc-900 transition-colors"
        >
          {cityName}
          {stateName ? `, ${stateName}` : ""}
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-zinc-700 font-medium truncate max-w-[260px]">
          {theater.name}
        </span>
      </nav>

      {/* Theater Header Card */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {theater.brand && (
                <span className="rounded-md bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
                  {theater.brand}
                </span>
              )}
              <VerifiedBadge
                source={theater.screens_count_source}
                status={theater.verification_status}
                detailed
              />
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-zinc-950">
              {theater.name}
            </h1>

            <div className="flex items-center gap-1.5 text-sm text-zinc-500">
              <MapPin className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>{formatStreetLine(theater)}</span>
            </div>

            {amenities.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-1.5">
                {amenities.map((a) => (
                  <span
                    key={a}
                    className="rounded-md border border-zinc-200/80 bg-zinc-50 px-2 py-0.5 text-xs text-zinc-600"
                  >
                    {a}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap md:flex-col items-start md:items-end gap-2 shrink-0">
            <div className="rounded-xl border border-zinc-200/80 bg-[#FAFAFA] px-4 py-2.5 text-left md:text-right">
              <div className="font-mono text-2xl font-semibold text-zinc-950 leading-none">
                {theater.screens_count}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                verified {theater.screens_count === 1 ? "auditorium" : "auditoriums"}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:border-zinc-400 transition-colors"
                >
                  Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {theater.website && (
                <a
                  href={theater.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:border-zinc-400 transition-colors"
                >
                  Showtimes
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Auditoriums Grid */}
      <section className="mt-8">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950">
            Auditoriums
          </h2>
          <span className="font-mono text-xs text-zinc-400">
            {ratedCount} of {theater.screens?.length ?? 0} with seat picks
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {(theater.screens || []).map((screen) => {
            const hasBest = Boolean(screen.best_seat)
            return (
              <Link
                key={screen.id}
                href={`/theaters/${params.city}/${theater.id}/screens/${screen.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 hover:border-zinc-900 transition-colors min-h-[116px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-zinc-400">
                    {String(screen.screen_number).padStart(2, "0")}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-300 group-hover:text-zinc-950 group-hover:translate-x-0.5 transition-all" />
                </div>

                <div className="mt-3">
                  <div className="font-display text-[15px] font-semibold text-zinc-950">
                    {screen.name || `Screen ${screen.screen_number}`}
                  </div>
                  <div className="mt-1.5">
                    {hasBest ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200/80 px-2 py-0.5 font-mono text-xs font-semibold text-amber-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                        Seat {screen.best_seat}
                      </span>
                    ) : (
                      <span className="text-xs text-zinc-400">No seat pick yet</span>
                    )}
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
