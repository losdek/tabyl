import { generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { loginDestination } from "@/lib/login-destination";
import { google, googleEnabled } from "@/server/google";
import { currentUser } from "@/server/session";

export async function GET(req: Request) {
  if (!googleEnabled()) return Response.redirect(new URL("/login?error=google_off", req.url), 302);
  const requestUrl = new URL(req.url);
  const linking = requestUrl.searchParams.get("link") === "1";
  const next = linking ? "/profile" : loginDestination(requestUrl.searchParams.get("next") ?? undefined);
  const user = await currentUser();
  if (linking && !user) return Response.redirect(new URL("/login?next=%2Fprofile", req.url), 302);
  if ((!linking && user) || (linking && user?.googleSub)) return Response.redirect(new URL(next, req.url), 302);
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = google().createAuthorizationURL(state, verifier, ["openid", "profile", "email"]);
  if (linking) url.searchParams.set("prompt", "select_account");
  const jar = await cookies();
  const opts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 };
  jar.set("g_state", state, opts);
  jar.set("g_verifier", verifier, opts);
  jar.set("g_next", next, opts);
  jar.set("g_link", user?.id ?? "-", opts);
  return Response.redirect(url, 302);
}
