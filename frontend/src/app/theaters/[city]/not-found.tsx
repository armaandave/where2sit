import Link from "next/link"

export default function NotFound() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-24 text-center">
      <div className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-400">404</div>
      <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-zinc-950">
        No theaters found
      </h1>
      <p className="mt-2 text-sm text-zinc-500">
        We couldn&apos;t find any verified theaters in that location.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-9 items-center px-4 rounded-lg bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
      >
        Back to home
      </Link>
    </div>
  )
}
