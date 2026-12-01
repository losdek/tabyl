import type { CardAd } from "@/server/ads";
import { AdCard } from "./AdCard";
import { FeedPagination } from "./FeedPagination";
import { Masonry } from "./Masonry";

export function Feed({ initial, favs, nextCursor, query, titleTag }: {
  initial: CardAd[];
  favs: ReadonlySet<string>;
  nextCursor: string | null;
  query: string;
  titleTag?: "h2" | "h3";
}) {
  const now = new Date();
  // Skip placeholders when choosing which early photos to preload.
  const priorityIds = initial.slice(0, 6).filter((ad) => ad.photo).slice(0, 2).map((ad) => ad.id);
  const cards = initial.map((ad, i) => (
    <AdCard key={ad.id} ad={ad} fav={favs.has(ad.id)} priority={priorityIds.includes(ad.id)} now={now} index={i % 24} titleTag={titleTag} />
  ));
  if (!nextCursor) return <Masonry>{cards}</Masonry>;
  return (
    <FeedPagination key={`${query}|${nextCursor}`} initialIds={initial.map((ad) => ad.id)} nextCursor={nextCursor} query={query} titleTag={titleTag}>
      {cards}
    </FeedPagination>
  );
}
