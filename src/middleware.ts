import { NextResponse, type NextRequest } from "next/server";

// Gives every browser an anonymous visitor id so the admin can see where shoppers drop off.
export function middleware(req: NextRequest) {
  if (req.cookies.get("mt_vid")) return NextResponse.next();
  const id = crypto.randomUUID();
  req.cookies.set("mt_vid", id); // visible to this request's server components
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set("mt_vid", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}

export const config = { matcher: ["/((?!_next/|api/payments|api/webhooks|favicon|.*\\.(?:svg|png|jpg|ico|css|js)$).*)"] };
