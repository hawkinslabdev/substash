import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { shareLinks, type ShareLink } from "@/lib/db/schema";
import { SHARE_SECRET } from "@/lib/auth/secret";
import { hmacSha256hex, timingSafeEqual } from "@/lib/utils/crypto";

const TTL_MS = 30 * 24 * 3600_000;

/** Links created before this moment are expired */
export const shareLinkCutoff = () => new Date(Date.now() - TTL_MS);

export async function findShareLink(token: string): Promise<ShareLink | null> {
  const row = db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.token, token))
    .get();
  if (!row || row.createdAt < shareLinkCutoff()) return null;
  const expected = await hmacSha256hex(
    `${row.stashId}${row.mediaType}`,
    SHARE_SECRET,
  );
  return timingSafeEqual(expected, row.hmac) ? row : null;
}
