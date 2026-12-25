import type { APIRoute } from "astro";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { isValidSession } from "@/lib/auth/state";

export const POST: APIRoute = async ({ request, cookies: jar }) => {
  // Ends every session, so a copied cookie dies too. Only a logged-in user may do that.
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token && (await isValidSession(token))) {
    const value = String(Date.now());
    db.insert(settings)
      .values({ key: "sessions_valid_from", value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run();
  }

  const proto = request.headers.get("x-forwarded-proto") ?? "";
  const url = new URL(request.url);
  const isHttps =
    url.protocol === "https:" || proto.split(",")[0].trim() === "https";

  const base = `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

  // Clear both the Secure and non-Secure variants so the cookie is gone
  // regardless of whether the browser or a proxy implicitly added Secure.
  const cookies = isHttps ? [`${base}; Secure`, base] : [base];

  const headers = new Headers({ "Content-Type": "application/json" });
  cookies.forEach((v) => headers.append("Set-Cookie", v));

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
