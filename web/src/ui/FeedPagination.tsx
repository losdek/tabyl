"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cardFromJSON, type CardJSON } from "@/server/serialize";
import { Masonry } from "./Masonry";

export function FeedPagination({
  children,
  initialIds,
  nextCursor,
  query,
  titleTag,
}: {
  children: ReactNode;
  initialIds: string[];
  nextCursor: string;
  query: string;
  titleTag?: "h2" | "h3";
}) {
  const [items, setItems] = useState<CardJSON[]>([]);
  const [NextCard, setNextCard] = useState<typeof import("./AdCard").AdCard>();
  const [fav, setFav] = useState(new Set<string>());
  const [cursor, setCursor] = useState<string | null>(nextCursor);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const now = new Date();

  const more = useCallback(async () => {
    if (!cursor || inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const [r, { AdCard }] = await Promise.all([
        fetch(`/api/v1/ads?${query}${query ? "&" : ""}cursor=${encodeURIComponent(cursor)}`),
        import("./AdCard"),
      ]);
      if (!r.ok) throw new Error("Could not load listings");
      const j: { items: CardJSON[]; nextCursor: string | null; favorites: string[] } = await r.json();
      setNextCard(() => AdCard);
      setItems((xs) => {
        const seen = new Set([...initialIds, ...xs.map((x) => x.id)]);
        return [...xs, ...j.items.filter((x) => !seen.has(x.id))];
      });
      setFav((f) => new Set([...f, ...j.favorites]));
      setCursor(j.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [cursor, initialIds, query]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      void more();
    }, { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, more]);

  return (
    <>
      <Masonry>
        {children}
        {NextCard && items.map((ad, i) => (
          <NextCard key={ad.id} ad={cardFromJSON(ad)} fav={fav.has(ad.id)} now={now} index={(initialIds.length + i) % 24} titleTag={titleTag} />
        ))}
      </Masonry>
      <div ref={sentinel} className="flex flex-col items-center gap-1 py-6">
        <span role="status" className="text-center text-sm text-mut">
          {failed ? "Не удалось загрузить объявления." : ""}
        </span>
        {cursor && (
          <a
            href={`?${query}${query ? "&" : ""}cursor=${encodeURIComponent(cursor)}`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              void more();
            }}
            className="link text-sm text-mut"
          >
            {loading ? "Загружаем…" : failed ? "Повторить" : "Показать ещё"}
          </a>
        )}
      </div>
    </>
  );
}
