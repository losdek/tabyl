import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { ads, users } from "@/db/schema";
import { categoryBySlug } from "@/domain/categories";
import { canViewAd } from "@/server/ad-access";
import { userForToken } from "@/server/auth-core";
import { SESSION_COOKIE } from "@/server/session";

export async function proxy(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();
  const [, resource, segment] = request.nextUrl.pathname.split("/");
  try {
    const id = decodeURIComponent(segment);
    if (await exists(request, resource, id)) return NextResponse.next();
    // An unmatched URL serves the HTML 404 while keeping the requested address.
    return NextResponse.rewrite(new URL("/404", request.url));
  } catch {
    // Let the page render its normal error UI when a lookup fails.
    return NextResponse.next();
  }
}

async function exists(request: NextRequest, resource: string, id: string) {
  if (resource === "c") return !!categoryBySlug(id);
  const db = await getDb();
  if (resource === "u") {
    const [user] = await db.select({ bannedAt: users.bannedAt }).from(users).where(eq(users.id, id));
    return !!user && !user.bannedAt;
  }
  const [ad] = await db.select({ status: ads.status, userId: ads.userId }).from(ads).where(eq(ads.id, id));
  if (!ad) return false;
  if (canViewAd(ad, null)) return true;
  const auth = request.headers.get("authorization");
  const token = request.cookies.get(SESSION_COOKIE)?.value || (auth?.startsWith("Bearer ") ? auth.slice(7) : null);
  return canViewAd(ad, await userForToken(db, token));
}

export const config = { matcher: ["/ad/:id", "/u/:id", "/c/:id"] };
