"use client"

import React from "react"

interface AuditoriumMapProps {
  /** Highlighted seat like "G10" or "F8" */
  highlightedSeat?: string | null
  /** Secondary community-voted seats like ["G11", "H10"] */
  secondarySeats?: string[]
  /** Optional interactive seat picker handler */
  onSelectSeat?: (seatCode: string) => void
  /** Compact mode for homepage preview */
  compact?: boolean
}

const DEFAULT_ROWS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K"]
const COMPACT_ROWS = ["B", "D", "F", "G", "H", "J"]

function parseSeat(code?: string | null): { row: string; num: number } | null {
  if (!code) return null
  const m = code.trim().toUpperCase().match(/^([A-Z])(\d{1,2})$/)
  if (!m) return null
  return { row: m[1], num: parseInt(m[2], 10) }
}

export default function AuditoriumMap({
  highlightedSeat,
  secondarySeats = [],
  onSelectSeat,
  compact = false,
}: AuditoriumMapProps) {
  const parsed = parseSeat(highlightedSeat)
  const secondarySet = new Set(secondarySeats.map((s) => s.toUpperCase()))

  // Ensure the highlighted row/column fits nicely inside the schematic grid
  const baseRows = compact ? COMPACT_ROWS : DEFAULT_ROWS
  const rows =
    parsed && !baseRows.includes(parsed.row) && !compact
      ? [...baseRows.slice(0, -1), parsed.row].sort()
      : baseRows

  const cols = compact ? 13 : Math.max(14, Math.min(20, (parsed?.num ?? 12) + 2))
  const interactive = Boolean(onSelectSeat)

  return (
    <div
      className={`w-full rounded-2xl border border-zinc-200/80 bg-white ${
        compact ? "px-5 py-4" : "px-5 py-6 sm:px-8 sm:py-7"
      }`}
    >
      {/* Curved Screen Arc */}
      <div className="flex flex-col items-center mb-5">
        <svg
          viewBox="0 0 320 26"
          className="w-full max-w-[300px] h-5 overflow-visible"
          aria-hidden="true"
        >
          <path
            d="M 14 20 Q 160 2 306 20"
            fill="none"
            stroke="#18181B"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M 24 23 Q 160 8 296 23"
            fill="none"
            stroke="#D97706"
            strokeOpacity="0.18"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </svg>
        <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-400">
          Screen
        </span>
      </div>

      {/* Seat Matrix */}
      <div className="flex flex-col items-center gap-1.5 sm:gap-2 overflow-x-auto py-1">
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-2 sm:gap-3">
            <span className="w-3.5 text-right font-mono text-[10px] text-zinc-400 select-none">
              {row}
            </span>
            <div className="flex items-center gap-1 sm:gap-1.5">
              {Array.from({ length: cols }, (_, i) => {
                const seatNum = i + 1
                const code = `${row}${seatNum}`
                const isMain = parsed?.row === row && parsed?.num === seatNum
                const isSecondary = !isMain && secondarySet.has(code)
                const isAisleGap = !compact && (seatNum === 3 || seatNum === cols - 2)

                return (
                  <React.Fragment key={code}>
                    {interactive ? (
                      <button
                        type="button"
                        onClick={() => onSelectSeat?.(code)}
                        title={`Seat ${code}`}
                        aria-label={`Select seat ${code}`}
                        className={`relative rounded-[4px] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 ${
                          compact ? "w-2.5 h-2.5" : "w-3.5 h-3.5 sm:w-4 sm:h-4"
                        } ${
                          isMain
                            ? "bg-amber-600 ring-4 ring-amber-500/20 scale-110"
                            : isSecondary
                            ? "bg-amber-200 border border-amber-400 hover:bg-amber-300"
                            : "bg-zinc-200/80 hover:bg-zinc-400"
                        }`}
                      />
                    ) : (
                      <span
                        title={`Seat ${code}`}
                        className={`inline-block rounded-[4px] transition-all ${
                          compact ? "w-2.5 h-2.5" : "w-3.5 h-3.5 sm:w-4 sm:h-4"
                        } ${
                          isMain
                            ? "bg-amber-600 ring-4 ring-amber-500/20 scale-110"
                            : isSecondary
                            ? "bg-amber-200 border border-amber-400"
                            : "bg-zinc-200/75"
                        }`}
                      />
                    )}
                    {isAisleGap && <span className="w-1.5 sm:w-2.5" aria-hidden="true" />}
                  </React.Fragment>
                )
              })}
            </div>
            <span className="w-3.5 text-left font-mono text-[10px] text-zinc-400 select-none">
              {row}
            </span>
          </div>
        ))}
      </div>

      {/* Subtle Legend */}
      <div className="mt-4 pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-amber-600 inline-block" />
            <span className="text-zinc-600 font-medium">
              {highlightedSeat ? `Selected: ${highlightedSeat.toUpperCase()}` : "Sweet spot"}
            </span>
          </span>
          {secondarySeats.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-amber-200 border border-amber-400 inline-block" />
              <span>Also voted</span>
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] text-zinc-400">
          {interactive ? "Click any seat to select" : "Schematic layout"}
        </span>
      </div>
    </div>
  )
}
