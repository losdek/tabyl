const H = [180, 130, 210, 150, 120, 190, 160, 140, 200, 125, 170, 150];

export function FeedSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] px-3 pt-24 md:px-8" aria-busy="true" aria-label="Загружаем объявления">
      <div className="columns-2 gap-2.5 md:columns-4 md:gap-4 lg:columns-5 xl:columns-6">
        {H.map((h, i) => (
          <div key={i} className="mb-4 break-inside-avoid">
            <div className="skeleton" style={{ height: h }} />
            <div className="skeleton mt-2 h-3.5 w-4/5" />
            <div className="skeleton mt-1.5 h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
