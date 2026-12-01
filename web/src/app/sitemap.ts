import { desc, eq } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { getDb } from "@/db/client";
import { ads } from "@/db/schema";
import { CATEGORIES } from "@/domain/categories";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = process.env.TABYL_ORIGIN ?? "http://localhost:3000";
  const pages = ["/", "/privacy", "/rules", ...CATEGORIES.map(({ slug }) => `/c/${slug}`)];
  const db = await getDb();
  const listings = await db
    .select({ id: ads.id, updatedAt: ads.updatedAt })
    .from(ads)
    .where(eq(ads.status, "active"))
    .orderBy(desc(ads.updatedAt), desc(ads.id))
    .limit(50_000 - pages.length);

  return [
    ...pages.map((page) => ({ url: new URL(page, origin).href })),
    ...listings.map(({ id, updatedAt }) => ({
      url: new URL(`/ad/${id}`, origin).href,
      lastModified: updatedAt,
    })),
  ];
}
