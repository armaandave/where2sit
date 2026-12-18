export default function Loading() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="h-4 w-32 rounded bg-zinc-200/70 animate-pulse" />
      <div className="space-y-2 pb-6 border-b border-zinc-200/80">
        <div className="h-9 w-56 rounded-lg bg-zinc-200/80 animate-pulse" />
        <div className="h-4 w-44 rounded bg-zinc-200/60 animate-pulse" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl border border-zinc-200/70 bg-white animate-pulse" />
        ))}
      </div>
    </div>
  )
}
