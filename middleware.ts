import { NextResponse, type NextRequest } from "next/server";
import { getVisitorIp, isBlocked, recordVisitor } from "@/lib/site-access";

export function middleware(request: NextRequest) {
  const ip = getVisitorIp(request.headers);
  if (!ip) return NextResponse.next();

  let blocked = false;
  try {
    blocked = isBlocked(ip);
    const prefetch = request.headers.has("next-router-prefetch") || request.headers.get("purpose") === "prefetch";
    if (blocked || !prefetch) recordVisitor(ip, request.nextUrl.pathname, blocked);
  } catch (error) {
    console.error("Site access storage unavailable", error);
  }
  if (blocked) {
    return NextResponse.json({ error: "访问已被站点拒绝" }, {
      status: 403,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  return NextResponse.next();
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/|imgs/|fonts/|generated/|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$).*)"],
};
