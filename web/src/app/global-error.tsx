"use client";

import { PageError } from "@/ui/PageError";
import "./globals.css";

export default function GlobalError() {
  return (
    <html lang="ru">
      <body>
        <title>Не удалось загрузить страницу — Табыл</title>
        <PageError />
      </body>
    </html>
  );
}
