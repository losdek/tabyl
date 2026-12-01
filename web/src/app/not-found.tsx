import Link from "next/link";
import { Logo } from "@/ui/Logo";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-sm content-center justify-items-center gap-3 px-4 text-center">
      <Link href="/" aria-label="На главную"><Logo className="h-7 w-auto" /></Link>
      <h1 className="mt-6 text-2xl font-medium">Страница не найдена</h1>
      <p className="text-mut">Проверьте адрес или поищите объявление по названию.</p>
      <Link href="/search" className="mt-2 flex min-h-11 items-center rounded-[12px] bg-ink px-5 font-medium text-on-ink">К поиску объявлений</Link>
    </main>
  );
}
