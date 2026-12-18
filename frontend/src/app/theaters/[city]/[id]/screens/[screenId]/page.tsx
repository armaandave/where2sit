"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { Check, ChevronRight, MessageSquare, Plus, X } from "lucide-react"
import {
  API_URL,
  BestSeatResponse,
  ScreenItem,
  Theater,
  cityHref,
  theaterHref,
} from "@/lib/api"
import AuditoriumMap from "@/components/AuditoriumMap"
import Loading from "./loading"

const FORBIDDEN_WORDS = [
  "fuck", "shit", "bitch", "asshole", "dick", "pussy", "bastard", "slut",
  "cunt", "faggot", "nigger", "retard", "whore", "rape", "nazi", "hitler",
  "chink", "spic", "kike", "coon", "dyke", "tranny", "kill yourself",
]

function validateSeat(seat: string): boolean {
  return /^[A-Za-z]{1,2}[0-9]{1,2}$/.test(seat) && seat.length <= 4
}

function containsProfanity(text: string): boolean {
  const lower = text.toLowerCase()
  return FORBIDDEN_WORDS.some((w) => lower.includes(w))
}

function formatRelativeDate(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  } catch {
    return ""
  }
}

export default function ScreenDetailsPage() {
  const params = useParams<{ city: string; id: string; screenId: string }>()
  const [theater, setTheater] = useState<Theater | null>(null)
  const [screen, setScreen] = useState<ScreenItem | null>(null)
  const [bestSeat, setBestSeat] = useState<BestSeatResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [suggestedSeat, setSuggestedSeat] = useState("")
  const [userNotes, setUserNotes] = useState("")
  const [seatError, setSeatError] = useState<string | null>(null)
  const [notesError, setNotesError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [justSaved, setJustSaved] = useState<string | null>(null)

  const loadData = async () => {
    try {
      const [theaterRes, bestRes] = await Promise.all([
        fetch(`${API_URL}/theaters/${params.id}`),
        fetch(`${API_URL}/screens/${params.screenId}/best_seat?optional=1`),
      ])

      if (!theaterRes.ok) throw new Error("Theater not found.")
      const tData: Theater = await theaterRes.json()
      setTheater(tData)

      const found = tData.screens?.find((s) => String(s.id) === params.screenId)
      if (!found) throw new Error("Screen not found.")
      setScreen(found)

      if (bestRes.ok) {
        const bData: BestSeatResponse = await bestRes.json()
        setBestSeat(bData.suggested_seat ? bData : null)
      } else {
        setBestSeat(null)
      }
    } catch (err: any) {
      setError(err.message || "Unable to load screen details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    setError(null)
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id, params.screenId])

  const handleSeatChange = (val: string) => {
    const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4)
    setSuggestedSeat(clean)
    setFormError(null)
    if (!clean) setSeatError(null)
    else if (!validateSeat(clean)) {
      setSeatError("Use a row letter and seat number, like G10.")
    } else {
      setSeatError(null)
    }
  }

  const handleNotesChange = (val: string) => {
    const clipped = val.slice(0, 140)
    setUserNotes(clipped)
    setFormError(null)
    if (clipped && containsProfanity(clipped)) {
      setNotesError("Please keep notes respectful and clean.")
    } else {
      setNotesError(null)
    }
  }

  const handleMapSelect = (code: string) => {
    setShowForm(true)
    handleSeatChange(code)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setJustSaved(null)

    const seat = suggestedSeat.trim().toUpperCase()
    if (!seat || !validateSeat(seat)) {
      setSeatError("Enter a valid seat like G10.")
      return
    }
    if (userNotes && containsProfanity(userNotes)) {
      setNotesError("Please keep notes respectful and clean.")
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch(`${API_URL}/screens/${params.screenId}/suggest_best_seat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          suggested_seat: seat,
          user_notes: userNotes.trim() || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || "Could not save suggestion.")
      }
      setSuggestedSeat("")
      setUserNotes("")
      setShowForm(false)
      setJustSaved(seat)
      await loadData()
    } catch (err: any) {
      setFormError(err.message || "Could not save suggestion.")
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <Loading />

  if (error || !theater || !screen) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-zinc-950">
          Screen not found
        </h1>
        <p className="mt-2 text-sm text-zinc-500">{error || "Unable to load screen."}</p>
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
  const screenTitle = screen.name || `Screen ${screen.screen_number}`

  // Active preview seat on the diagram: form input while editing, otherwise community consensus
  const activeSeat =
    showForm && validateSeat(suggestedSeat)
      ? suggestedSeat
      : bestSeat?.suggested_seat || null

  const secondarySeats = (bestSeat?.tally || [])
    .slice(1, 5)
    .map((t) => t.suggested_seat)

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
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
        <Link
          href={theaterHref(theater)}
          className="hover:text-zinc-900 transition-colors truncate max-w-[200px]"
        >
          {theater.name}
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-zinc-700 font-medium">{screenTitle}</span>
      </nav>

      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200/80">
        <div>
          <div className="text-xs font-medium text-zinc-500">{theater.name}</div>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-[-0.03em] text-zinc-950">
            {screenTitle}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowForm((prev) => !prev)
            setJustSaved(null)
          }}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 transition-colors shrink-0"
        >
          {showForm ? (
            <>
              <X className="w-4 h-4" />
              Close form
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              Suggest a seat
            </>
          )}
        </button>
      </div>

      {justSaved && (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-800">
          <Check className="w-4 h-4 shrink-0" />
          <span>
            Saved your recommendation for seat{" "}
            <strong className="font-mono">{justSaved}</strong>.
          </span>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Best Seat Summary + Form */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
              Recommended seat
            </div>

            {bestSeat ? (
              <div className="mt-4">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-5xl font-semibold tracking-tight text-zinc-950">
                    {bestSeat.suggested_seat}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 font-mono text-xs font-medium text-amber-800">
                    {bestSeat.votes} {bestSeat.votes === 1 ? "pick" : "picks"}
                  </span>
                </div>

                {bestSeat.user_notes && (
                  <p className="mt-4 text-sm text-zinc-600 leading-relaxed border-t border-zinc-100 pt-4">
                    &ldquo;{bestSeat.user_notes}&rdquo;
                  </p>
                )}

                {bestSeat.tally && bestSeat.tally.length > 1 && (
                  <div className="mt-5 pt-4 border-t border-zinc-100">
                    <div className="text-[11px] font-medium text-zinc-400 mb-2">
                      Other community picks
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {bestSeat.tally.slice(1, 6).map((item) => (
                        <span
                          key={item.suggested_seat}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-xs text-zinc-700"
                        >
                          <span className="font-semibold">{item.suggested_seat}</span>
                          <span className="text-zinc-400">×{item.votes}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4">
                <div className="font-display text-lg font-medium text-zinc-900">
                  No seat pick yet
                </div>
                <p className="mt-1.5 text-sm text-zinc-500 leading-relaxed">
                  Been to {screenTitle}? Click a seat on the diagram or suggest the sweet spot
                  for future moviegoers.
                </p>
                {!showForm && (
                  <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-zinc-950 underline underline-offset-4 hover:text-amber-700 transition-colors"
                  >
                    Add the first seat pick
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Inline Suggestion Form */}
          {showForm && (
            <div className="rounded-2xl border border-zinc-900/15 bg-white p-6 shadow-sm">
              <h2 className="font-display text-base font-semibold text-zinc-950">
                Suggest the best seat
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Type a seat code or tap any seat on the diagram.
              </p>

              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="seat-input" className="text-xs font-medium text-zinc-700">
                      Seat code
                    </label>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {suggestedSeat.length}/4
                    </span>
                  </div>
                  <input
                    id="seat-input"
                    type="text"
                    value={suggestedSeat}
                    onChange={(e) => handleSeatChange(e.target.value)}
                    placeholder="e.g. G10"
                    required
                    className={`w-full h-10 px-3 rounded-lg border bg-white font-mono text-sm uppercase text-zinc-950 placeholder:text-zinc-400 placeholder:normal-case focus:outline-none transition-colors ${
                      seatError
                        ? "border-red-400 focus:border-red-500"
                        : "border-zinc-200 focus:border-zinc-900"
                    }`}
                  />
                  {seatError && <p className="mt-1 text-xs text-red-600">{seatError}</p>}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="notes-input" className="text-xs font-medium text-zinc-700">
                      Note <span className="text-zinc-400 font-normal">(optional)</span>
                    </label>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {userNotes.length}/140
                    </span>
                  </div>
                  <textarea
                    id="notes-input"
                    rows={3}
                    value={userNotes}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    placeholder="Eye-level center, great legroom, no railing in view..."
                    className={`w-full px-3 py-2.5 rounded-lg border bg-white text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none resize-none transition-colors ${
                      notesError
                        ? "border-red-400 focus:border-red-500"
                        : "border-zinc-200 focus:border-zinc-900"
                    }`}
                  />
                  {notesError && <p className="mt-1 text-xs text-red-600">{notesError}</p>}
                </div>

                {formError && <p className="text-xs text-red-600">{formError}</p>}

                <button
                  type="submit"
                  disabled={submitting || Boolean(seatError) || Boolean(notesError)}
                  className="w-full h-10 rounded-xl bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                >
                  {submitting ? "Saving..." : "Save seat pick"}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right: Interactive Auditorium Map + Recent Notes */}
        <div className="lg:col-span-7 space-y-4">
          <AuditoriumMap
            highlightedSeat={activeSeat}
            secondarySeats={secondarySeats}
            onSelectSeat={handleMapSelect}
          />

          {bestSeat?.recent_suggestions && bestSeat.recent_suggestions.length > 0 && (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 mb-3">
                <MessageSquare className="w-3.5 h-3.5 text-zinc-400" />
                <span>Recent viewer notes</span>
              </div>
              <div className="divide-y divide-zinc-100">
                {bestSeat.recent_suggestions.slice(0, 8).map((s) => (
                  <div key={s.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="shrink-0 mt-0.5 rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-900">
                        {s.suggested_seat}
                      </span>
                      <p className="text-sm text-zinc-600 leading-snug">
                        {s.user_notes || <span className="text-zinc-400 italic">No note added</span>}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-zinc-400">
                      {formatRelativeDate(s.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
