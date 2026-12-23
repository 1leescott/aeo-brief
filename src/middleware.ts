import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const COOKIE = "aeo_workspace";

export function middleware(request: NextRequest) {
  const existing = request.cookies.get(COOKIE)?.value;
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) {
    return NextResponse.next();
  }
  const id = crypto.randomUUID();
  const headers = new Headers(request.headers);
  const prior = request.headers.get("cookie");
  headers.set("cookie", prior ? `${prior}; ${COOKIE}=${id}` : `${COOKIE}=${id}`);
  const response = NextResponse.next({ request: { headers } });
  response.cookies.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
