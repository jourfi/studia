import { ACCESS_COOKIE, ACCESS_MAX_AGE, accessPassword, accessToken, sameText } from "@/lib/access";

/** Checks the password and, if it's right, remembers this browser for a year. */
export async function POST(request: Request) {
  const password = accessPassword();
  const body = (await request.json().catch(() => ({}))) as { password?: string };
  if (!password) return Response.json({ ok: true });

  // A short pause makes guessing slow.
  await new Promise((r) => setTimeout(r, 400));
  const given = typeof body.password === "string" ? body.password.trim() : "";
  if (!sameText(await accessToken(given), await accessToken(password))) {
    return Response.json({ error: "Wrong password." }, { status: 401 });
  }

  const res = Response.json({ ok: true });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.headers.append(
    "Set-Cookie",
    `${ACCESS_COOKIE}=${await accessToken(password)}; Path=/; Max-Age=${ACCESS_MAX_AGE}; HttpOnly; SameSite=Lax${secure}`,
  );
  return res;
}
