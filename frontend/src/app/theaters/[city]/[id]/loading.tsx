export default function Loading() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="h-4 w-48 rounded bg-zinc-200/70 animate-pulse" />
      <div className="h-40 rounded-2xl border border-zinc-200/70 bg-white animate-pulse" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl border border-zinc-200/70 bg-white animate-pulse" />
        ))}
      </div>
    </div>
  )
}
