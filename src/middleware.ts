import { NextResponse, type NextRequest } from "next/server";
import { isVisitorId, VISITOR_COOKIE } from "@/lib/visitor-cookie";

// Gives every browser an anonymous visitor id so the admin can see where shoppers drop off.
export function middleware(req: NextRequest) {
  if (isVisitorId(req.cookies.get(VISITOR_COOKIE)?.value)) return NextResponse.next();
  const id = crypto.randomUUID();
  req.cookies.set(VISITOR_COOKIE, id); // visible to this request's server components
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set(VISITOR_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}

export const config = { matcher: ["/((?!_next/|api/payments|api/webhooks|favicon|.*\\.(?:svg|png|jpg|ico|css|js)$).*)"] };
