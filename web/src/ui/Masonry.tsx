export function Masonry({ children }: { children: React.ReactNode }) {
  return <div className="columns-2 gap-2.5 md:columns-4 md:gap-4 lg:columns-5 xl:columns-6">{children}</div>;
}
