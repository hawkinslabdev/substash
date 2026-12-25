import { defineMiddleware, sequence } from "astro:middleware";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { isCrossSiteWrite } from "@/lib/auth/csrf";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { findShareLink } from "@/lib/auth/share-link";
import { getPinHash, isValidSession } from "@/lib/auth/state";
import { scheduleSearchSync } from "@/lib/search/sync";

// Start cron-based search index sync (runs on app launch + every 6 hours).
// Guarded inside scheduleSearchSync with a globalThis flag — safe under HMR.
scheduleSearchSync();

// Static/non-data paths that are always public
const PAGE_BYPASS = [
  "/auth",
  "/share/",
  "/_astro/",
  "/manifest",
  "/sw.js",
  "/favicon",
];

// Stream stays gated: same-origin <video> range requests carry the SameSite=Lax cookie
const API_BYPASS = ["/api/auth/"];

function unauth401() {
  return new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}

function getSetting(key: string): string | null {
  return (
    db.select().from(settings).where(eq(settings.key, key)).get()?.value ?? null
  );
}

// A share key unlocks only its own page and, for scenes, that scene's stream
async function isValidShareKey(
  shareKey: string,
  pathname: string,
): Promise<boolean> {
  if (getSetting("share_enabled") !== "true") return false;
  const row = await findShareLink(shareKey);
  if (!row) return false;
  return (
    pathname === row.originalPath ||
    (row.mediaType === "scene" &&
      pathname === `/api/stash/stream/${row.stashId}`)
  );
}

// Cached HTML requests deleted asset hashes, and replays authed pages on BACK after logout
const noStoreHtml = defineMiddleware(async (_ctx, next) => {
  const res = await next();
  if (res.headers.get("content-type")?.includes("text/html")) {
    res.headers.set("Cache-Control", "no-store, must-revalidate");
  }
  return res;
});

// 'unsafe-inline' covers Astro's inline scripts, 'unsafe-eval' the title script preview in Settings
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://rsms.me",
  "font-src 'self' https://rsms.me",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const securityHeaders = defineMiddleware(async (_ctx, next) => {
  const res = await next();
  // Response.redirect() has immutable headers
  const out = new Response(res.body, res);
  out.headers.set("Content-Security-Policy", CSP);
  out.headers.set("X-Frame-Options", "SAMEORIGIN");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "same-origin");
  return out;
});

const csrfGuard = defineMiddleware(({ request }, next) =>
  isCrossSiteWrite(request)
    ? Response.json({ error: "Forbidden" }, { status: 403 })
    : next(),
);

const authGate = defineMiddleware(
  async ({ request, cookies, redirect }, next) => {
    // undefined → enforce auth without Secure flag (same as false).
    // false → auth via cookie without Secure flag (reverse-proxy HTTPS).
    // true  → auth via cookie with Secure flag (direct HTTPS).

    const pinEnabled = getSetting("pin_enabled") === "true";
    if (!pinEnabled) return next();

    const { pathname, searchParams } = new URL(request.url);

    if (API_BYPASS.some((p) => pathname.startsWith(p))) return next();
    if (PAGE_BYPASS.some((p) => pathname.startsWith(p))) return next();

    const shareKey = searchParams.get("shareKey");
    if (shareKey && (await isValidShareKey(shareKey, pathname))) return next();

    // Validate session cookie
    const token = cookies.get(SESSION_COOKIE)?.value;
    if (!(await getPinHash())) return next();

    if (!token || !(await isValidSession(token))) {
      if (pathname.startsWith("/api/")) return unauth401();
      return redirect(`/auth?from=${encodeURIComponent(pathname)}`);
    }

    return next();
  },
);

export const onRequest = sequence(
  securityHeaders,
  noStoreHtml,
  csrfGuard,
  authGate,
);
