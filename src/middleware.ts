import { NextResponse, type NextRequest } from "next/server";
import { adminPageFor } from "@/lib/admin/path";
import { pageOff } from "@/lib/site/offer";
import { isVisitorId, VISITOR_COOKIE } from "@/lib/visitor-cookie";

// Gives every browser an anonymous visitor id so the admin can see where shoppers drop off, and answers
// the admin panel at its own address (ADMIN_PATH).
export function middleware(req: NextRequest) {
  const page = adminPageFor(req.nextUrl.pathname);
  const known = isVisitorId(req.cookies.get(VISITOR_COOKIE)?.value);
  const id = known ? "" : crypto.randomUUID();
  if (id) req.cookies.set(VISITOR_COOKIE, id); // visible to this request's server components
  const init = id ? { request: { headers: req.headers } } : undefined;

  let res: NextResponse;
  if (page) {
    // A rewrite only stays inside the app when the server is started with -H 0.0.0.0 or localhost: Next.js
    // turns 127.0.0.1 into "localhost" here, and would then send the request out to itself.
    const url = req.nextUrl.clone();
    // No page has this address, so the site's ordinary "page not found" answers.
    url.pathname = page === "hidden" ? "/no-such-page" : page;
    if (page === "hidden") url.search = "";
    res = url.pathname === req.nextUrl.pathname ? NextResponse.next(init) : NextResponse.rewrite(url, init);
    // Kept out of search engines here rather than in robots.txt, which would tell everyone the address.
    if (page !== "hidden") res.headers.set("X-Robots-Tag", "noindex, nofollow");
  } else if (pageOff(req.nextUrl.pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/no-such-page";
    url.search = "";
    res = NextResponse.rewrite(url, init);
  } else res = NextResponse.next(init);

  if (id) res.cookies.set(VISITOR_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}

// /admin is named as well, because the first pattern leaves out addresses that end like a file.
export const config = { matcher: ["/((?!_next/|api/payments|api/webhooks|favicon|.*\\.(?:svg|png|jpg|ico|css|js)$).*)", "/admin/:path*"] };
