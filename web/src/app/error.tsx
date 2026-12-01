"use client";

import { PageError } from "@/ui/PageError";

export default function Error({ retry }: { retry: () => void }) {
  return <PageError retry={retry} />;
}
