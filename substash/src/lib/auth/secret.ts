import * as fs from "fs";
import * as path from "path";
import { SHARE_SECRET as CONFIGURED } from "astro:env/server";
import { DB_PATH } from "@/lib/db";
import { generateToken } from "@/lib/utils/crypto";

// Published in the README and compose files, so worthless as a secret
const PLACEHOLDERS = ["substash-default-secret", "your_share_secret_here"];

/** Kept outside the database, so a leaked database alone can't forge sessions */
function generatedSecret(): string {
  const file = path.join(path.dirname(DB_PATH), "share-secret");
  if (!fs.existsSync(file))
    fs.writeFileSync(file, generateToken(48), { flag: "wx", mode: 0o600 });
  return fs.readFileSync(file, "utf8");
}

export const SHARE_SECRET =
  CONFIGURED && !PLACEHOLDERS.includes(CONFIGURED)
    ? CONFIGURED
    : generatedSecret();
