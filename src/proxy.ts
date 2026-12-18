import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, accessPassword, accessToken, sameText } from "@/lib/access";

/** Everything stays behind the password until it's been entered once in this browser. */
export async function proxy(request: NextRequest) {
  const password = accessPassword();
  if (!password) return NextResponse.next();

  const cookie = request.cookies.get(ACCESS_COOKIE)?.value ?? "";
  if (cookie && sameText(cookie, await accessToken(password))) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return Response.json({ error: "Studia is locked. Enter the password first." }, { status: 401 });
  }
  const url = new URL("/unlock", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Everything except Next's own files, the icon, and the unlock page and its API.
    "/((?!_next/static|_next/image|favicon.ico|unlock|api/unlock).*)",
  ],
};
