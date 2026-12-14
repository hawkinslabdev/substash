import type { APIRoute } from "astro";
import { STASH_URL, STASH_API_KEY, STASH_TIMEOUT_MS } from "astro:env/server";
import { clampRange } from "@/lib/utils/range";

const PASSTHROUGH = [
  "Content-Type",
  "Content-Length",
  "Content-Range",
  "Accept-Ranges",
];

export const GET: APIRoute = async ({ params, request }) => {
  const { id } = params;
  if (!id || !/^\d+$/.test(id))
    return new Response("Bad request", { status: 400 });

  const upstreamHeaders: Record<string, string> = {};
  if (STASH_API_KEY) upstreamHeaders["ApiKey"] = STASH_API_KEY;

  const range = clampRange(request.headers.get("Range"));
  if (range) upstreamHeaders["Range"] = range;

  // Time out only the wait for headers: a slow client may take long on the body
  const timeout = new AbortController();
  const tid = setTimeout(() => timeout.abort(), STASH_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(`${STASH_URL}/scene/${id}/stream`, {
      headers: upstreamHeaders,
      // Client gone (scrolled past, seeked) drops the upstream request too
      signal: AbortSignal.any([request.signal, timeout.signal]),
    });
  } catch {
    return timeout.signal.aborted
      ? new Response("Upstream timeout", { status: 504 })
      : new Response("Upstream unavailable", { status: 502 });
  } finally {
    clearTimeout(tid);
  }

  const headers = new Headers();
  for (const h of PASSTHROUGH) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has("Accept-Ranges")) headers.set("Accept-Ranges", "bytes");

  return new Response(upstream.body, { status: upstream.status, headers });
};
