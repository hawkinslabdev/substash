import type { APIRoute } from "astro";
import { db } from "@/lib/db";
import { comments } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { ulid } from "@/lib/utils/ulid";

const MAX_BODY = 64 * 1024;

export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const stashId = url.searchParams.get("stashId");
  if (!stashId) return new Response("Missing stashId", { status: 400 });

  const rows = await db
    .select()
    .from(comments)
    .where(eq(comments.stashId, stashId))
    .orderBy(comments.createdAt);

  return new Response(JSON.stringify(rows), {
    headers: { "Content-Type": "application/json" },
  });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  if (
    !body?.stashId ||
    typeof body.stashId !== "string" ||
    !body.body ||
    typeof body.body !== "string" ||
    !["scene", "image"].includes(body.mediaType) ||
    (body.parentId != null && typeof body.parentId !== "string")
  ) {
    return new Response("Missing or invalid stashId, body, or mediaType", {
      status: 400,
    });
  }
  if (body.body.length > MAX_BODY) {
    return new Response("Comment too long", { status: 413 });
  }

  const row = {
    id: ulid(),
    stashId: body.stashId,
    mediaType: body.mediaType as "scene" | "image",
    parentId: body.parentId ?? null,
    body: body.body,
    metadata: body.metadata ? JSON.stringify(body.metadata) : null,
    createdAt: new Date(),
  };

  await db.insert(comments).values(row);

  return new Response(JSON.stringify(row), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
};
