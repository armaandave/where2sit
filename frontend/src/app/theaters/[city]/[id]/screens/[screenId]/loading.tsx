export default function Loading() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="h-4 w-64 rounded bg-zinc-200/70 animate-pulse" />
      <div className="h-12 w-56 rounded-lg bg-zinc-200/80 animate-pulse" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 h-56 rounded-2xl border border-zinc-200/70 bg-white animate-pulse" />
        <div className="lg:col-span-7 h-72 rounded-2xl border border-zinc-200/70 bg-white animate-pulse" />
      </div>
    </div>
  )
}
