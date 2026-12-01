/** Only app-relative paths can be used after sign-in. */
export function loginDestination(value: string | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//")) return "/";
  const origin = "https://tabyl.invalid";
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.pathname.startsWith("//")) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
