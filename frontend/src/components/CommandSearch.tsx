"use client"

import React, { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Search, MapPin, Film, ArrowRight, Loader2 } from "lucide-react"
import {
  API_URL,
  CitySummary,
  Theater,
  cityHref,
  theaterHref,
} from "@/lib/api"

interface CommandSearchProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CommandSearch({ open, onOpenChange }: CommandSearchProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState("")
  const [cities, setCities] = useState<CitySummary[]>([])
  const [theaters, setTheaters] = useState<Theater[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  // Load city list once on first open
  useEffect(() => {
    if (!open || cities.length > 0) return
    fetch(`${API_URL}/cities/summary`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setCities(data)
      })
      .catch(() => {})
  }, [open, cities.length])

  // Focus input when opened
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20)
    } else {
      setQuery("")
      setTheaters([])
      setActiveIndex(0)
    }
  }, [open])

  // Live debounced theater search
  useEffect(() => {
    if (!open) return
    const q = query.trim()
    if (!q) {
      setTheaters([])
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      fetch(`${API_URL}/theaters/search?q=${encodeURIComponent(q)}&limit=8`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => {
          if (Array.isArray(data)) setTheaters(data)
        })
        .catch(() => {})
        .finally(() => setLoading(false))
    }, 140)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, open])

  const qLower = query.trim().toLowerCase()
  const matchedCities = qLower
    ? cities
        .filter((c) => `${c.city}, ${c.state ?? ""}`.toLowerCase().includes(qLower))
        .slice(0, 5)
    : cities.slice(0, 6)

  const items: Array<
    | { kind: "city"; data: CitySummary }
    | { kind: "theater"; data: Theater }
  > = [
    ...matchedCities.map((c) => ({ kind: "city" as const, data: c })),
    ...theaters.map((t) => ({ kind: "theater" as const, data: t })),
  ]

  useEffect(() => {
    setActiveIndex(0)
  }, [query, theaters.length, matchedCities.length])

  const selectItem = (item: (typeof items)[number]) => {
    onOpenChange(false)
    if (item.kind === "city") {
      router.push(cityHref(item.data.city, item.data.state))
    } else {
      router.push(theaterHref(item.data))
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (items[activeIndex]) {
        selectItem(items[activeIndex])
      } else if (query.trim()) {
        onOpenChange(false)
        router.push(`/theaters/search/${encodeURIComponent(query.trim())}`)
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 gap-0 max-w-xl overflow-hidden border border-zinc-200 bg-white shadow-2xl rounded-2xl [&>button]:hidden">
        <DialogTitle className="sr-only">Search theaters and cities</DialogTitle>
        <div className="flex items-center px-4 border-b border-zinc-100">
          <Search className="w-4 h-4 text-zinc-400 shrink-0 mr-3" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search any US theater, chain, or city..."
            className="w-full h-13 py-3.5 text-[15px] bg-transparent text-zinc-950 placeholder:text-zinc-400 focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 text-zinc-400 animate-spin ml-2 shrink-0" />}
          <kbd className="ml-2 text-[10px] font-mono text-zinc-400 border border-zinc-200 rounded px-1.5 py-0.5">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {items.length === 0 && !loading ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              No matches for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {matchedCities.length > 0 && (
                <div className="mb-1.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    {qLower ? "Cities" : "Major Cities"}
                  </div>
                  {matchedCities.map((c, idx) => {
                    const isActive = idx === activeIndex
                    return (
                      <button
                        key={`${c.city}-${c.state}`}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectItem({ kind: "city", data: c })}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-colors ${
                          isActive ? "bg-zinc-100 text-zinc-950" : "text-zinc-700 hover:bg-zinc-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="font-medium text-sm truncate">
                            {c.city}
                            {c.state ? `, ${c.state}` : ""}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-zinc-400 shrink-0 ml-3">
                          {c.theaters_count} {c.theaters_count === 1 ? "theater" : "theaters"}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {theaters.length > 0 && (
                <div>
                  <div className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Theaters
                  </div>
                  {theaters.map((t, tIdx) => {
                    const idx = matchedCities.length + tIdx
                    const isActive = idx === activeIndex
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectItem({ kind: "theater", data: t })}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-colors ${
                          isActive ? "bg-zinc-100 text-zinc-950" : "text-zinc-700 hover:bg-zinc-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Film className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-sm text-zinc-950 truncate">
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
      </DialogContent>
    </Dialog>
  )
}
