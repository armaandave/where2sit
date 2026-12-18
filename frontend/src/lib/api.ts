export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "https://api.where2sit.com"

export interface TheaterAddress {
  street?: string | null
  city?: string | null
  state?: string | null
  postcode?: string | null
  country?: string | null
}

export interface ScreenItem {
  id: number
  name: string | null
  screen_number: number
  is_imax?: boolean | null
  best_seat?: string | null
  best_seat_votes?: number
  suggestions_count?: number
  notes?: string | null
}

export interface Theater {
  id: number
  name: string
  brand?: string | null
  operator?: string | null
  street?: string | null
  city?: string | null
  state?: string | null
  postcode?: string | null
  country?: string | null
  address?: TheaterAddress | null
  lat?: number | null
  lon?: number | null
  website?: string | null
  fandango_url?: string | null
  ct_url?: string | null
  screens_count: number
  screens_count_source?: string | null
  verification_status?: string | null
  verified_at?: string | null
  amenities?: string[]
  suggestions_count?: number
  screens?: ScreenItem[]
}

export interface CitySummary {
  city: string
  state: string | null
  slug: string
  theaters_count: number
  screens_count: number
}

export interface SiteStats {
  theaters_count: number
  screens_count: number
  cities_count: number
  states_count: number
  verified_multi_count: number
  last_verified_at: string | null
  suggestions_count: number
}

export interface SeatTallyItem {
  suggested_seat: string
  votes: number
  latest_timestamp: string
}

export interface SeatSuggestion {
  id: number
  suggested_seat: string
  user_notes: string | null
  timestamp: string
}

export interface BestSeatResponse {
  suggested_seat: string
  votes: number
  total_suggestions: number
  user_notes: string | null
  timestamp: string
  tally: SeatTallyItem[]
  recent_suggestions: SeatSuggestion[]
}

export function slugifyCity(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, "-")
}

export function cityHref(city: string, state?: string | null): string {
  const slug = encodeURIComponent(slugifyCity(city))
  return state ? `/theaters/${slug}?state=${encodeURIComponent(state)}` : `/theaters/${slug}`
}

export function theaterHref(theater: Pick<Theater, "id" | "city" | "state" | "address">): string {
  const city = theater.city || theater.address?.city || "theater"
  const state = theater.state || theater.address?.state
  const slug = encodeURIComponent(slugifyCity(city))
  return state
    ? `/theaters/${slug}/${theater.id}?state=${encodeURIComponent(state)}`
    : `/theaters/${slug}/${theater.id}`
}

export function formatStreetLine(theater: Pick<Theater, "street" | "city" | "state" | "postcode" | "address">): string {
  const street = theater.street || theater.address?.street
  const city = theater.city || theater.address?.city
  const state = theater.state || theater.address?.state
  const postcode = theater.postcode || theater.address?.postcode
  const cityState = [city, state].filter(Boolean).join(", ")
  const locality = [cityState, postcode].filter(Boolean).join(" ")
  return [street, locality].filter(Boolean).join(" · ")
}

export function formatVerificationSource(source?: string | null): string {
  if (!source) return "Verified"
  if (source.includes("fandango") && source.includes("cinematreasures")) {
    return "Verified via Fandango & Cinema Treasures"
  }
  if (source.includes("fandango")) {
    return "Verified via Fandango & chain directory"
  }
  if (source.includes("cinematreasures")) {
    return "Verified via Cinema Treasures & official site"
  }
  return "Verified screen count"
}

export function formatHighlightAmenities(amenities?: string[]): string[] {
  if (!amenities || amenities.length === 0) return []
  const priority = [
    "IMAX",
    "Dolby Cinema",
    "Dolby Atmos",
    "RPX",
    "4DX",
    "ScreenX",
    "Recliner Seats",
    "Reserved Seating",
    "Dine-In",
    "Laser Projection",
  ]
  const found: string[] = []
  for (const p of priority) {
    const match = amenities.find((a) => a.toLowerCase().includes(p.toLowerCase()))
    if (match && !found.includes(p)) found.push(p)
  }
  return found.slice(0, 4)
}
