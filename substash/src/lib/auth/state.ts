import { PIN_OVERRIDE } from "astro:env/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { SHARE_SECRET } from "@/lib/auth/secret";
import { validateSessionToken } from "@/lib/auth/session";
import { sha256hex } from "@/lib/utils/crypto";

function getSetting(key: string): string | null {
  return (
    db.select().from(settings).where(eq(settings.key, key)).get()?.value ?? null
  );
}

/** 0 means sessions never expire, which the user has to pick in Settings */
export const getSessionHours = () =>
  parseInt(getSetting("session_hours") ?? "720", 10);

export async function getPinHash(): Promise<string | null> {
  return (
    getSetting("pin_hash") ??
    (PIN_OVERRIDE ? await sha256hex(PIN_OVERRIDE) : null)
  );
}

export async function isValidSession(token: string): Promise<boolean> {
  const pinHash = await getPinHash();
  if (!pinHash) return false;
  return validateSessionToken(
    token,
    pinHash,
    SHARE_SECRET,
    getSessionHours(),
    Number(getSetting("sessions_valid_from") ?? 0),
  );
}
