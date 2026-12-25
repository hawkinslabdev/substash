const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/** Astro's own origin check skips JSON bodies, so this covers every write */
export function isCrossSiteWrite(request: Request): boolean {
  if (SAFE_METHODS.includes(request.method)) return false;

  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";

  // Browsers omit Sec-Fetch-Site over plain HTTP, except on localhost
  const origin = request.headers.get("origin");
  if (!origin) return false; // not a browser
  if (!URL.canParse(origin)) return true; // "null" from sandboxed pages
  // A cross-site page can't set X-Forwarded-Host without a CORS preflight, so it is safe here
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0].trim() ??
    request.headers.get("host");
  return new URL(origin).host !== host;
}
