import type { APIRoute } from "astro";
import { getSecret, PIN_OVERRIDE, TRUSTED_PROXY_HOPS } from "astro:env/server";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import {
  clearAttempts,
  recordAttempt,
  type Attempts,
} from "@/lib/auth/lockout";
import { hashPin, isLegacyHash, verifyPin } from "@/lib/auth/pin";
import { SHARE_SECRET } from "@/lib/auth/secret";
import { getPinHash, getSessionHours } from "@/lib/auth/state";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session";

const PIN_RE = /^[a-zA-Z0-9]{6}$/;

function getSetting(key: string): string | null {
  return (
    db.select().from(settings).where(eq(settings.key, key)).get()?.value ?? null
  );
}

function upsert(key: string, value: string) {
  db.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}

const loadAttempts = (): Attempts =>
  JSON.parse(getSetting("login_attempts") ?? "{}");

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const body = await request.json().catch(() => ({}));
  if (!PIN_RE.test(body.pin ?? "")) {
    return Response.json({ error: "Invalid PIN format" }, { status: 400 });
  }

  // Clients can fake every entry except the last N, which the proxies append
  const forwardedFor =
    TRUSTED_PROXY_HOPS > 0
      ? request.headers
          .get("x-forwarded-for")
          ?.split(",")
          .at(-TRUSTED_PROXY_HOPS)
          ?.trim()
      : undefined;
  const ip = forwardedFor || clientAddress;
  // Counted before any await, so parallel guesses can't slip past the limit
  const attempts = loadAttempts();
  const banned = recordAttempt(attempts, ip);
  upsert("login_attempts", JSON.stringify(attempts));

  const usingOverride = PIN_OVERRIDE && body.pin === PIN_OVERRIDE;

  const pinHash = getSetting("pin_hash");
  if (!pinHash && !usingOverride) {
    return Response.json({ error: "No PIN configured" }, { status: 401 });
  }

  // A ban answers exactly like a wrong PIN, even when the PIN is right
  const pinMatches = pinHash ? await verifyPin(body.pin, pinHash) : false;
  if (banned || (!usingOverride && !pinMatches)) {
    await new Promise((r) => setTimeout(r, 300));
    return Response.json({ error: "Invalid PIN" }, { status: 401 });
  }
  const latest = loadAttempts();
  clearAttempts(latest, ip);
  upsert("login_attempts", JSON.stringify(latest));

  if (pinMatches && isLegacyHash(pinHash!)) {
    upsert("pin_hash", await hashPin(body.pin));
  }

  const effectiveHash = (await getPinHash())!;
  const sessionHours = getSessionHours();
  const { token, expiresAt } = await createSessionToken(
    effectiveHash,
    SHARE_SECRET,
    sessionHours,
  );

  const secure = getSecret("PUBLIC_AUTH_COOKIE_SECURE") === "true";
  const maxAge = expiresAt ? Math.floor((expiresAt - Date.now()) / 1000) : 0;
  const cookieParts = [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
    ...(maxAge > 0 ? [`Max-Age=${maxAge}`] : []),
  ];

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": cookieParts.join("; "),
    },
  });
};
