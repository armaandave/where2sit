import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export function middleware(request: NextRequest) {
  const host = request.headers.get("host") || ""
  if (host.toLowerCase() === "www.where2sit.com") {
    const url = request.nextUrl.clone()
    url.hostname = "where2sit.com"
    url.protocol = "https:"
    url.port = ""
    return NextResponse.redirect(url, 308)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
