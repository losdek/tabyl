"use client";

export function PageError({ retry }: { retry?: () => void }) {
  return (
    <main className="mx-auto grid min-h-[75dvh] max-w-sm content-center justify-items-center gap-3 px-4 text-center">
      <h1 className="text-2xl font-medium">Не удалось загрузить страницу</h1>
      <p className="text-mut">Попробуйте ещё раз или вернитесь на главную.</p>
      <button type="button" onClick={retry ?? (() => window.location.reload())} className="mt-2 min-h-11 rounded-[12px] bg-ink px-5 font-medium text-on-ink">
        Повторить
      </button>
      {/* Use a full navigation even when the app router is recovering. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="link py-2 text-sm">На главную</a>
    </main>
  );
}
