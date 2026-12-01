import { decodeIdToken } from "arctic";
import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { loginDestination } from "@/lib/login-destination";
import { AuthError, createSession, userForGoogle } from "@/server/auth-core";
import { google, googleEnabled } from "@/server/google";
import { mergeGuestFavs } from "@/server/guest-favs";
import { currentUser, setSessionCookie } from "@/server/session";

export async function GET(req: Request) {
  const origin = new URL(process.env.TABYL_ORIGIN ?? req.url).origin;
  if (!googleEnabled()) return Response.redirect(`${origin}/login`, 302);
  const url = new URL(req.url);
  const jar = await cookies();
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const next = loginDestination(jar.get("g_next")?.value);
  const verifier = jar.get("g_verifier")?.value;
  const link = jar.get("g_link")?.value;
  const linking = !!link && link !== "-";
  const failure = linking ? "/profile?google=error" : "/login?error=google";
  if (!state || state !== jar.get("g_state")?.value) return Response.redirect(`${origin}${failure}`, 302);
  try {
    const current = await currentUser();
    if (!code || !verifier || !link || link !== (current?.id ?? "-")) return Response.redirect(`${origin}${failure}`, 302);
    const tokens = await google().validateAuthorizationCode(code, verifier);
    const claims = decodeIdToken(tokens.idToken()) as { sub: string; email?: string; name?: string };
    const db = await getDb();
    const user = await userForGoogle(db, claims, current);
    if (linking) return Response.redirect(`${origin}/profile?google=linked`, 302);
    const s = await createSession(db, user.id);
    await setSessionCookie(s.token);
    await mergeGuestFavs(db, user.id);
  } catch (e) {
    const destination = !linking && e instanceof AuthError && e.code === "banned" ? "/login?error=banned" : failure;
    return Response.redirect(`${origin}${destination}`, 302);
  } finally {
    jar.delete("g_state");
    jar.delete("g_verifier");
    jar.delete("g_next");
    jar.delete("g_link");
  }
  return Response.redirect(`${origin}${next}`, 302);
}
