"use client"

import React from "react"
import { CheckCircle2 } from "lucide-react"
import { formatVerificationSource } from "@/lib/api"

interface VerifiedBadgeProps {
  source?: string | null
  status?: string | null
  detailed?: boolean
}

export default function VerifiedBadge({
  source,
  status,
  detailed = false,
}: VerifiedBadgeProps) {
  if (!status && !source) return null
  const label = formatVerificationSource(source)

  return (
    <span
      title={label}
      className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
    >
      <CheckCircle2 className="w-3 h-3 shrink-0" />
      <span>{detailed ? label : "Verified"}</span>
    </span>
  )
}
